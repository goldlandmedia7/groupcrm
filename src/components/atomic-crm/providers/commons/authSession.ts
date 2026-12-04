import type { AuthProvider, CoreAdminProps } from "ra-core";
import { CONFIGURATION_STORE_KEY } from "../../root/ConfigurationContext";
import type { CrmDataProvider } from "../types";
import type { Sale } from "../../types";

export const IS_INITIALIZED_CACHE_KEY = "RaStore.auth.is_initialized";
export const CURRENT_SALE_CACHE_KEY = "RaStore.auth.current_sale";
export const USER_STORAGE_KEY = "user";

function getStorage(): Storage | null {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function markSystemInitialized(): void {
  getStorage()?.setItem(IS_INITIALIZED_CACHE_KEY, "true");
}

export function clearAuthSessionCache(): void {
  const storage = getStorage();
  storage?.removeItem(IS_INITIALIZED_CACHE_KEY);
  storage?.removeItem(CURRENT_SALE_CACHE_KEY);
}

export function getCachedFakeUser(): Sale | null {
  try {
    const raw = getStorage()?.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Sale;
    if (
      parsed &&
      !parsed.disabled &&
      (parsed.id !== undefined || parsed.email)
    ) {
      return parsed;
    }
  } catch {
    // Ignore malformed session JSON
  }
  return null;
}

export function syncStoredUserProfile(sale: Sale): void {
  const current = getCachedFakeUser();
  if (current?.id === sale.id) {
    getStorage()?.setItem(USER_STORAGE_KEY, JSON.stringify(sale));
  }
}

async function prefetchConfiguration(
  dataProvider: CrmDataProvider,
  store: NonNullable<CoreAdminProps["store"]>,
) {
  try {
    const config = await dataProvider.getConfiguration();
    if (Object.keys(config).length > 0) {
      store.setItem(CONFIGURATION_STORE_KEY, config);
    }
  } catch {
    // Non-critical: config will load via useConfigurationLoader
  }
}

/**
 * Deepens the AuthProvider seam by owning configuration pre-fetch and store
 * cleanup across login, OAuth callback, and logout.
 */
export function withSessionConfigSync(
  authProvider: AuthProvider,
  dataProvider: CrmDataProvider,
  store: NonNullable<CoreAdminProps["store"]>,
): AuthProvider {
  return {
    ...authProvider,
    login: async (params: any) => {
      const result = await authProvider.login(params);
      await prefetchConfiguration(dataProvider, store);
      return result;
    },
    handleCallback: async (params: any) => {
      if (!authProvider.handleCallback) {
        throw new Error(
          "handleCallback is not implemented in the authProvider",
        );
      }
      const result = await authProvider.handleCallback(params);
      await prefetchConfiguration(dataProvider, store);
      return result;
    },
    logout: async (params: any) => {
      try {
        store.removeItem(CONFIGURATION_STORE_KEY);
        clearAuthSessionCache();
      } catch {
        // Ignore storage errors during logout
      }
      return authProvider.logout(params);
    },
  };
}
