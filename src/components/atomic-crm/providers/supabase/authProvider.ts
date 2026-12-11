import type { AuthProvider } from "ra-core";
import { supabaseAuthProvider } from "ra-supabase-core";

import { canAccessProfile, toCrmIdentity } from "../commons/canAccess";
import {
  clearAuthSessionCache,
  CURRENT_SALE_CACHE_KEY,
  IS_INITIALIZED_CACHE_KEY,
} from "../commons/authSession";
import { getSupabaseClient } from "./supabase";

const getBaseAuthProvider = () =>
  supabaseAuthProvider(getSupabaseClient(), {
    getIdentity: async () => {
      const sale = await getSale();

      if (sale == null) {
        const { data } = await getSupabaseClient().auth.getSession();
        if (data?.session?.user) {
          return {
            id: data.session.user.id,
            user_id: data.session.user.id,
            fullName: data.session.user.email || "Team Member",
          };
        }
        throw new Error("Not authenticated");
      }

      return toCrmIdentity(sale);
    },
  });

function getLocalStorage(): Storage | null {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export async function getIsInitialized() {
  const storage = getLocalStorage();
  const cachedValue = storage?.getItem(IS_INITIALIZED_CACHE_KEY);
  if (cachedValue != null) {
    return cachedValue === "true";
  }

  try {
    const { data, error } = await getSupabaseClient()
      .from("init_state")
      .select("is_initialized");
    if (error) {
      throw error;
    }

    const initializedValue = data?.at(0)?.is_initialized;
    const isInitialized =
      initializedValue === true ||
      initializedValue === 1 ||
      initializedValue === "1";

    if (isInitialized) {
      storage?.setItem(IS_INITIALIZED_CACHE_KEY, "true");
    } else {
      storage?.removeItem(IS_INITIALIZED_CACHE_KEY);
    }

    return isInitialized;
  } catch {
    // If the init_state table query fails, try to check if we have a valid session
    // instead of immediately logging out the user
    try {
      const { data: sessionData } = await getSupabaseClient().auth.getSession();
      if (sessionData?.session) {
        storage?.setItem(IS_INITIALIZED_CACHE_KEY, "true");
        return true;
      }
    } catch {
      // Ignore: will fall through to return false
    }
    storage?.removeItem(IS_INITIALIZED_CACHE_KEY);
    return false;
  }
}

let inflightSalePromise: Promise<any> | null = null;

export async function loadSaleProfile(userId: string) {
  const supabase = getSupabaseClient();
  let { data: sale, error: saleError } = await supabase
    .from("sales")
    .select(
      "id,user_id,first_name,last_name,avatar,administrator,disabled,email,status",
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (saleError && ["42703", "PGRST204"].includes(saleError.code || "")) {
    const legacySale = await supabase
      .from("sales")
      .select(
        "id,user_id,first_name,last_name,avatar,administrator,disabled,email",
      )
      .eq("user_id", userId)
      .maybeSingle();
    sale = legacySale.data ? { ...legacySale.data, status: undefined } : null;
    saleError = legacySale.error;
  }

  if (saleError || !sale) return { sale: null, error: saleError };

  // sales.user_id and tenant_memberships.user_id both reference auth.users;
  // PostgREST cannot infer a direct sales -> tenant_memberships relationship.
  // Fetch memberships separately instead of embedding an invalid relation.
  let { data: memberships, error: membershipError } = await supabase
    .from("tenant_memberships")
    .select("role_id,access_role_id,status,tenant_id,is_default")
    .eq("user_id", userId);

  if (
    membershipError &&
    ["42703", "PGRST204"].includes(membershipError.code || "")
  ) {
    const legacyMemberships = await supabase
      .from("tenant_memberships")
      .select("role_id,status,tenant_id")
      .eq("user_id", userId);
    memberships = (legacyMemberships.data || []).map((membership) => ({
      ...membership,
      access_role_id: null,
      is_default: false,
    }));
    membershipError = legacyMemberships.error;
  }

  if (membershipError) return { sale: null, error: membershipError };

  const accessRoleIds = [
    ...new Set(
      (memberships || [])
        .map((membership: any) => membership.access_role_id)
        .filter((roleId: unknown) => roleId !== null && roleId !== undefined),
    ),
  ];
  const legacyRoleIds = [
    ...new Set(
      (memberships || [])
        .filter((membership: any) => !membership.access_role_id)
        .map((membership: any) => membership.role_id)
        .filter((roleId: unknown) => roleId !== null && roleId !== undefined),
    ),
  ];
  const roles: any[] = [];
  const roleQueries = await Promise.all([
    accessRoleIds.length
      ? supabase.from("access_roles").select("*").in("id", accessRoleIds)
      : Promise.resolve({ data: [], error: null }),
    legacyRoleIds.length
      ? supabase.from("roles").select("*").in("id", legacyRoleIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const { data, error } of roleQueries) {
    if (error) return { sale: null, error };
    roles.push(...(data || []));
  }

  const roleById = new Map(roles.map((role) => [String(role.id), role]));
  const mappedMemberships = (memberships || []).map((membership: any) => {
    const role = roleById.get(
      String(membership.access_role_id || membership.role_id),
    );
    const key =
      role?.key || role?.name?.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const label = role?.label || role?.name;
    return {
      ...membership,
      roles: key || label ? [{ key, label }] : [],
    };
  });
  const activeMembership = mappedMemberships.find(
    (membership: any) => membership.status === "active",
  );
  const activeRole = activeMembership?.roles?.[0];

  return {
    sale: {
      ...sale,
      tenant_memberships: mappedMemberships,
      tenant_ids: mappedMemberships
        .filter((membership: any) => membership.status === "active")
        .map((membership: any) => membership.tenant_id),
      role_key: activeRole?.key,
      role_name: activeRole?.label,
    },
    error: null,
  };
}

const getSale = async () => {
  const storage = getLocalStorage();
  const cachedValue = storage?.getItem(CURRENT_SALE_CACHE_KEY);
  if (cachedValue != null) {
    try {
      const parsed = JSON.parse(cachedValue);
      if (parsed && parsed.id != null) {
        return parsed;
      }
    } catch {
      storage?.removeItem(CURRENT_SALE_CACHE_KEY);
    }
  }

  if (inflightSalePromise) {
    return inflightSalePromise;
  }

  inflightSalePromise = (async () => {
    try {
      const { data: dataSession, error: errorSession } =
        await getSupabaseClient().auth.getSession();

      // Shouldn't happen after login but just in case
      if (dataSession?.session?.user == null || errorSession) {
        return undefined;
      }

      const { sale: dataSale, error: errorSale } = await loadSaleProfile(
        dataSession.session.user.id,
      );

      // Reject missing or disabled accounts immediately
      if (
        dataSale == null ||
        errorSale ||
        dataSale.disabled ||
        (dataSale.status && dataSale.status !== "active")
      ) {
        if (
          dataSale?.disabled ||
          (dataSale?.status && dataSale.status !== "active")
        ) {
          console.warn("[AUTH TRACE] signOut: sale account disabled", {
            userId: dataSession?.session?.user.id,
          });
          clearCache();
          await getSupabaseClient().auth.signOut();
        }
        return undefined;
      }

      // Extract the first active role key from tenant_memberships
      // Stringify the sale data and add the role key
      const saleData = {
        ...dataSale,
      };

      storage?.setItem(CURRENT_SALE_CACHE_KEY, JSON.stringify(saleData));
      return saleData;
    } finally {
      inflightSalePromise = null;
    }
  })();

  return inflightSalePromise;
};

function clearCache() {
  const storage = getLocalStorage();
  storage?.removeItem(IS_INITIALIZED_CACHE_KEY);
  storage?.removeItem(CURRENT_SALE_CACHE_KEY);
}

export const getAuthProvider = (): AuthProvider => {
  const baseAuthProvider = getBaseAuthProvider();
  return {
    ...baseAuthProvider,
    login: async (params) => {
      if (params.ssoDomain) {
        const { error } = await getSupabaseClient().auth.signInWithSSO({
          domain: params.ssoDomain,
        });
        if (error) {
          throw error;
        }
        return;
      }
      return baseAuthProvider.login(params);
    },
    logout: async (params) => {
      clearAuthSessionCache();
      try {
        return await baseAuthProvider.logout(params);
      } catch {
        // Ignore 403/network errors on remote signOut; local session is cleared
        return undefined;
      }
    },
    checkError: async (error) => {
      const status = error?.status ?? error?.statusCode;
      console.warn("[AUTH TRACE] checkError:", {
        status,
        message: error?.message,
      });
      // Never log out on 403 RLS/permission errors for individual resources
      if (status === 403) {
        return;
      }
      if (status === 401) {
        // Try to refresh the session first
        const { data } = await getSupabaseClient().auth.getSession();
        if (data?.session) {
          const { data: refreshed, error: refreshError } =
            await getSupabaseClient().auth.refreshSession();
          if (!refreshError && refreshed?.session) {
            // Session refreshed successfully, don't log out
            return;
          }
        }
        // Refresh failed or no session - clear cache and let the error propagate
        // which will cause the user to be redirected to login
        clearAuthSessionCache();
        throw error;
      }
    },
    checkAuth: async (_params) => {
      // Users are on the set-password page, nothing to do
      if (
        window.location.pathname === "/set-password" ||
        window.location.hash.includes("#/set-password")
      ) {
        return;
      }
      // Users are on the forgot-password page, nothing to do
      if (
        window.location.pathname === "/forgot-password" ||
        window.location.hash.includes("#/forgot-password")
      ) {
        return;
      }
      // Users are on the sign-up page, nothing to do
      if (
        window.location.pathname === "/sign-up" ||
        window.location.hash.includes("#/sign-up")
      ) {
        return;
      }

      const { data: sessionData, error: sessionError } =
        await getSupabaseClient().auth.getSession();
      if (!sessionError && sessionData?.session) {
        return;
      }

      // Try to refresh the session once before logging out
      try {
        const { data: refreshed, error: refreshError } =
          await getSupabaseClient().auth.refreshSession();
        if (!refreshError && refreshed?.session) {
          return;
        }
      } catch {
        // Refresh failed, continue
      }

      const isInitialized = await getIsInitialized();
      if (!isInitialized) {
        clearAuthSessionCache();
        throw {
          redirectTo: "/sign-up",
          message: false,
        };
      }

      clearAuthSessionCache();
      throw {
        redirectTo: "/login",
        message: false,
      };
    },
    canAccess: async (params) => {
      const sale = await getSale();
      if (sale?.user_id) {
        try {
          const { data, error } = await getSupabaseClient().rpc(
            "crm_has_permission",
            {
              _user_id: sale.user_id,
              _permission_key: `${params.resource}.${params.action}`,
              _tenant_id:
                sale.tenant_memberships?.find(
                  (membership: any) => membership.is_default,
                )?.tenant_id ??
                sale.tenant_memberships?.find(
                  (membership: any) => membership.status === "active",
                )?.tenant_id ??
                null,
            },
          );
          if (!error && typeof data === "boolean") return data;
        } catch {
          // Keep the current role map during the additive migration rollout.
        }
      }
      return canAccessProfile(sale, params);
    },
    getAuthorizationDetails(authorizationId: string) {
      return getSupabaseClient().auth.oauth.getAuthorizationDetails(
        authorizationId,
      );
    },
    approveAuthorization(authorizationId: string) {
      return getSupabaseClient().auth.oauth.approveAuthorization(
        authorizationId,
      );
    },
    denyAuthorization(authorizationId: string) {
      return getSupabaseClient().auth.oauth.denyAuthorization(authorizationId);
    },
  };
};
