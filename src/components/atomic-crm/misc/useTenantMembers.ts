import { useGetList } from "ra-core";
import type { Sale } from "../types";

interface TenantMembershipRow {
  id: number;
  user_id: string;
  status: string;
}

interface UseTenantMembersOptions {
  enabled: boolean;
  /** Users not offered (already members, the caller, ...). */
  excludedUserIds?: string[];
}

/**
 * Active, enabled members of one company (tenant). The server re-checks
 * eligibility on every write; this list only drives the UI.
 */
export function useTenantMembers(
  tenantId: number | undefined,
  { enabled, excludedUserIds = [] }: UseTenantMembersOptions,
): { members: Sale[]; isLoading: boolean } {
  const isEnabled = enabled && tenantId != null;
  const { data: memberships = [], isPending: isMembershipsPending } =
    useGetList<TenantMembershipRow>(
      "tenant_memberships",
      {
        filter: { tenant_id: tenantId, status: "active" },
        pagination: { page: 1, perPage: 500 },
      },
      { enabled: isEnabled, meta: { persist: false } },
    );

  const excluded = new Set(excludedUserIds);
  const candidateIds = [
    ...new Set(memberships.map((m) => m.user_id).filter(Boolean)),
  ].filter((id) => !excluded.has(id));

  const { data: profiles = [], isPending: isProfilesPending } =
    useGetList<Sale>(
      "sales",
      {
        filter: { "user_id@in": `(${candidateIds.join(",")})` },
        pagination: { page: 1, perPage: candidateIds.length || 1 },
        sort: { field: "first_name", order: "ASC" },
      },
      {
        enabled: isEnabled && candidateIds.length > 0,
        meta: { persist: false },
      },
    );

  return {
    members: candidateIds.length > 0 ? profiles.filter((s) => !s.disabled) : [],
    isLoading:
      isEnabled &&
      (isMembershipsPending || (candidateIds.length > 0 && isProfilesPending)),
  };
}
