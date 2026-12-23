import type { AuthProvider } from "ra-core";
import { supabaseAuthProvider } from "ra-supabase-core";

import { toCrmIdentity } from "../commons/canAccess";
import { getStoredActiveTenantId } from "@/hooks/useTenant";
import {
  clearAuthSessionCache,
  CURRENT_SALE_CACHE_KEY,
  IS_INITIALIZED_CACHE_KEY,
} from "../commons/authSession";
import { disablePush } from "../../work/pushSubscription";
import { getSupabaseClient } from "./supabase";
import { loadMfaStatus } from "../../mfa/mfaApi";
import { loadMustChangePassword } from "../../password/passwordChangeApi";
import {
  clearPermissionCache,
  hasPermission,
  loadMyPermissions,
  resolvePermissionTenant,
} from "./permissions";

const getBaseAuthProvider = () =>
  supabaseAuthProvider(getSupabaseClient(), {
    getIdentity: async () => {
      const { data: sessionData, error: sessionError } =
        await getSupabaseClient().auth.getSession();

      if (sessionError || !sessionData?.session?.user) {
        throw new Error("Not authenticated");
      }

      const userId = sessionData.session.user.id;
      // loadSaleProfile resolves to { sale, error }, not the sale itself.
      // Reading the wrapper as the sale made every user fall through to the
      // fallback below, so identity.id became the auth UUID instead of the
      // numeric sales.id that sales_id / owner_id columns expect.
      const { sale } = (await loadSaleProfile(userId)) ?? { sale: null };

      if (sale != null && sale.user_id) {
        return toCrmIdentity(sale);
      }

      // Fallback: create identity from session data, resolving profile
      // against the authenticated user ID rather than using raw email.
      const email = sessionData.session.user.email;
      const baseName =
        email && email.includes("@")
          ? email
              .split("@")[0]
              .replace(/\.[0-9]+$/, "")
              .replace(/\d+$/, "")
          : "Team Member";

      return {
        id: userId,
        user_id: userId,
        fullName: baseName || "Team Member",
      };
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

const inflightSalePromise: Map<string, Promise<any>> = new Map();

export async function loadSaleProfile(userId: string) {
  const supabase = getSupabaseClient();
  const storage = getLocalStorage();

  if (inflightSalePromise.has(userId)) {
    return inflightSalePromise.get(userId);
  }

  inflightSalePromise.set(
    userId,
    (async () => {
      try {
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
          sale = legacySale.data
            ? { ...legacySale.data, status: undefined }
            : null;
          saleError = legacySale.error;
        }

        if (saleError || !sale) {
          inflightSalePromise.delete(userId);
          return { sale: null, error: saleError };
        }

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

        if (membershipError) {
          inflightSalePromise.delete(userId);
          return { sale: null, error: membershipError };
        }

        const accessRoleIds = [
          ...new Set(
            (memberships || [])
              .map((membership: any) => membership.access_role_id)
              .filter(
                (roleId: unknown) => roleId !== null && roleId !== undefined,
              ),
          ),
        ];
        const legacyRoleIds = [
          ...new Set(
            (memberships || [])
              .filter((membership: any) => !membership.access_role_id)
              .map((membership: any) => membership.role_id)
              .filter(
                (roleId: unknown) => roleId !== null && roleId !== undefined,
              ),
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
          if (error) {
            inflightSalePromise.delete(userId);
            return { sale: null, error };
          }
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

        const saleData = {
          ...sale,
          tenant_memberships: mappedMemberships,
          tenant_ids: mappedMemberships
            .filter((membership: any) => membership.status === "active")
            .map((membership: any) => membership.tenant_id),
          role_key: activeRole?.key,
          role_name: activeRole?.label,
        };

        storage?.setItem(CURRENT_SALE_CACHE_KEY, JSON.stringify(saleData));
        inflightSalePromise.delete(userId);
        return { sale: saleData, error: null };
      } catch (error) {
        inflightSalePromise.delete(userId);
        throw error;
      }
    })(),
  );

  return inflightSalePromise.get(userId);
}

const getSale = async () => {
  const { data: sessionData, error: sessionError } =
    await getSupabaseClient().auth.getSession();

  if (sessionError || !sessionData?.session?.user) {
    return null;
  }

  const result = await loadSaleProfile(sessionData.session.user.id);
  return result.sale ?? null;
};

export const getAuthProvider = (): AuthProvider => {
  const baseAuthProvider = getBaseAuthProvider();
  return {
    ...baseAuthProvider,
    login: async (params) => {
      clearPermissionCache();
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
      // Stop this device getting the next person's alerts. Needs the session,
      // so it runs before sign-out; a failure must not block signing out.
      await disablePush().catch(() => undefined);
      clearAuthSessionCache();
      clearPermissionCache();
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
        // Only clear cache if truly not initialized (new user onboarding)
        clearAuthSessionCache();
        throw {
          redirectTo: "/sign-up",
          message: false,
        };
      }

      // If initialized but no session: user may be in transition; do NOT clear
      // the sale cache arbitrarily. Instead, allow the app to proceed and let
      // getIdentity/profile fetching resolve the state on the next render.
      // Removed: clearAuthSessionCache() that was causing "Pending Pending" hydration race.
      throw {
        redirectTo: "/login",
        message: false,
      };
    },
    canAccess: async (params) => {
      // Fail closed: the UI never grants more than the database would.
      const sale = await getSale();
      if (!sale?.user_id || sale.disabled) return false;
      try {
        const permissions = await loadMyPermissions(sale.user_id);
        const tenantId = resolvePermissionTenant(
          getStoredActiveTenantId(),
          sale.tenant_memberships,
        );
        return hasPermission(
          permissions,
          tenantId,
          `${params.resource}.${params.action}`,
        );
      } catch (error) {
        console.error("Permission check failed", error);
        return false;
      }
    },
    // Two-step login state; MfaGate only runs when the provider offers it
    // (the FakeRest demo provider does not).
    getMfaStatus: loadMfaStatus,
    // First sign-in with a password an admin set (see PasswordChangeGate).
    getMustChangePassword: loadMustChangePassword,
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
