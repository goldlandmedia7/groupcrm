import { useQuery } from "@tanstack/react-query";
import { useDataProvider } from "ra-core";
import { useTenantContext } from "@/hooks/useTenant";
import type { CrmDataProvider, TenantOwnedResource } from "../providers/types";

export interface TenantChoice {
  id: number;
  name: string;
}

/**
 * Decides which operating company a new record belongs to: the only one where
 * the person may add it, otherwise the one selected in the header. With "Group"
 * selected (or a company they cannot add to) `needsChoice` is true and the
 * person must pick one of `choices`.
 */
export const useRecordTenant = (resource: TenantOwnedResource) => {
  const dataProvider = useDataProvider<CrmDataProvider>();
  const { tenant, tenants } = useTenantContext();
  // Under "auth" so AccessSync refreshes it when the person's access changes.
  const { data: allowedIds, isPending } = useQuery({
    queryKey: ["auth", "creatableTenants", resource],
    queryFn: () => dataProvider.getCreatableTenantIds(resource),
  });

  const choices: TenantChoice[] = tenants.flatMap(({ tenant_id, name }) =>
    tenant_id != null && allowedIds?.includes(tenant_id)
      ? [{ id: tenant_id, name }]
      : [],
  );
  const selected = choices.find(({ id }) => id === tenant?.tenant_id);
  const tenantId = choices.length === 1 ? choices[0].id : selected?.id;

  return {
    choices,
    isPending,
    tenantId,
    needsChoice: tenantId === undefined && choices.length > 1,
  };
};
