import type { AuthProvider } from "ra-core";
import { supabaseAuthProvider } from "ra-supabase-core";

import { canAccessProfile, toCrmIdentity } from "../commons/canAccess";
import {
  clearAuthSessionCache,
  CURRENT_SALE_CACHE_KEY,
  IS_INITIALIZED_CACHE_KEY,
} from "../commons/authSession";
import { getSupabaseClient } from "./supabase";
import { workspaceDomainAllowlist } from "../../login/authConfig";

const getBaseAuthProvider = () =>
  supabaseAuthProvider(getSupabaseClient(), {
    getIdentity: async () => {
      const sale = await getSale();

      if (sale == null) {
        const { data } = await getSupabaseClient().auth.getSession();
        if (data?.session?.user) {
          return {
            id: data.session.user.id,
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
    const { data } = await getSupabaseClient()
      .from("init_state")
      .select("is_initialized");
    const isInitialized = data?.at(0)?.is_initialized > 0;

    if (isInitialized) {
      storage?.setItem(IS_INITIALIZED_CACHE_KEY, "true");
    } else {
      storage?.removeItem(IS_INITIALIZED_CACHE_KEY);
    }

    return isInitialized ?? false;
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

      // Check that the user's email is in the workspace domain allowlist
      // Allow subdomains (e.g., user@qaconnect.goldlandcontracting.ae matches goldlandcontracting.ae)
      const userEmail = dataSession.session.user.email;
      if (userEmail && workspaceDomainAllowlist.length > 0) {
        const emailDomain = userEmail.split("@")[1]?.toLowerCase();
        const isAuthorizedDomain = workspaceDomainAllowlist.some(
          (allowedDomain) =>
            emailDomain === allowedDomain ||
            emailDomain.endsWith("." + allowedDomain),
        );
        if (!isAuthorizedDomain) {
          // User is not in the allowlist - clear cache and return undefined
          // so the fallback identity uses the raw Supabase session
          console.warn("[AUTH TRACE] domain not in allowlist", {
            userEmail,
            workspaceDomainAllowlist,
          });
          clearCache();
          return undefined;
        }
      }

      const { data: dataSale, error: errorSale } = await getSupabaseClient()
        .from("sales")
        .select(
          `
          id, first_name, last_name, avatar, administrator, disabled,
          tenant_memberships!inner (
            role_id,
            status,
            tenant_id,
            roles!inner (key, label)
          )
        `,
        )
        .match({ user_id: dataSession?.session?.user.id })
        .single();

      // Reject missing or disabled accounts immediately
      if (dataSale == null || errorSale || dataSale.disabled) {
        if (dataSale?.disabled) {
          console.warn("[AUTH TRACE] signOut: sale account disabled", {
            userId: dataSession?.session?.user.id,
          });
          clearCache();
          await getSupabaseClient().auth.signOut();
        }
        return undefined;
      }

      // Extract the first active role key from tenant_memberships
      const memberships = dataSale.tenant_memberships || [];
      const activeMembership = memberships.find(
        (m: any) => m.status === "active",
      );
      const roleKey = activeMembership?.roles?.key;

      // Stringify the sale data and add the role key
      const saleData = {
        ...dataSale,
        role_key: roleKey,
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
      return true;

      const isInitialized = await getIsInitialized();
      if (!isInitialized) return false;

      // Get the current user
      const sale = await getSale();
      if (sale == null) {
        const { data } = await getSupabaseClient().auth.getSession();
        return Boolean(data?.session);
      }

      // Compute access rights from the sale role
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
