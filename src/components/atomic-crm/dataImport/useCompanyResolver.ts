import { useCallback, useMemo } from "react";
import { useDataProvider, useGetIdentity } from "ra-core";

import type { Company } from "../types";
import { fetchRecordsWithCache } from "./fetchRecordsWithCache";

/**
 * Resolves companies by name, creating the missing ones. Both the contact and
 * the deal importer name companies in a text column, so they share one cache:
 * a company named twice in a CSV is created once. Only client companies of the
 * operating company imported into are reused.
 */
export function useCompanyResolver() {
  const { identity } = useGetIdentity();
  const dataProvider = useDataProvider();

  // Cache is dependent of dataProvider, so it's safe to use it as a dependency
  const cachesByTenant = useMemo(
    () => new Map<number | undefined, Map<string, Company>>(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataProvider],
  );

  return useCallback(
    (names: string[], tenantId?: number) => {
      const cache = cachesByTenant.get(tenantId) ?? new Map<string, Company>();
      cachesByTenant.set(tenantId, cache);
      return fetchRecordsWithCache<Company>(
        "companies",
        cache,
        names,
        (name) => ({
          name,
          tenant_id: tenantId,
          created_at: new Date().toISOString(),
          sales_id: identity?.id,
        }),
        dataProvider,
        tenantId === undefined ? {} : { tenant_id: tenantId },
      );
    },
    [cachesByTenant, dataProvider, identity?.id],
  );
}
