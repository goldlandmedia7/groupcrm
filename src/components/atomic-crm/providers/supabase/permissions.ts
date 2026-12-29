import { getSupabaseClient } from "./supabase";

/** Permissions the signed-in user holds, keyed by tenant (null = group level). */
export interface PermissionSet {
  readonly byTenant: ReadonlyMap<number | null, ReadonlySet<string>>;
}

interface PermissionRow {
  tenant_id: number | null;
  permission_key: string;
}

let cached: { userId: string; promise: Promise<PermissionSet> } | null = null;

export function buildPermissionSet(
  rows: readonly PermissionRow[],
): PermissionSet {
  const byTenant = new Map<number | null, Set<string>>();
  for (const row of rows) {
    const tenantId = row.tenant_id == null ? null : Number(row.tenant_id);
    const keys = byTenant.get(tenantId) ?? new Set<string>();
    keys.add(row.permission_key);
    byTenant.set(tenantId, keys);
  }
  return { byTenant };
}

/**
 * Loads every (tenant, permission) the user holds with one call to
 * crm_my_permissions(), which applies the same rules as the RLS helper
 * crm_has_permission(). Cached per user until clearPermissionCache().
 */
export function loadMyPermissions(userId: string): Promise<PermissionSet> {
  if (cached?.userId === userId) return cached.promise;
  const promise = (async () => {
    const { data, error } = await getSupabaseClient().rpc("crm_my_permissions");
    if (error) throw error;
    return buildPermissionSet((data ?? []) as PermissionRow[]);
  })();
  cached = { userId, promise };
  // Do not cache failures: the next check retries.
  promise.catch(() => {
    if (cached?.promise === promise) cached = null;
  });
  return promise;
}

/** Forget the cached permissions (sign-in, sign-out, live access changes). */
export function clearPermissionCache(): void {
  cached = null;
}

export function hasPermission(
  permissions: PermissionSet,
  tenantId: number | null,
  permissionKey: string,
): boolean {
  return permissions.byTenant.get(tenantId)?.has(permissionKey) ?? false;
}

/** The tenants where the user holds a permission, in id order. */
export function tenantsWithPermission(
  permissions: PermissionSet,
  permissionKey: string,
): number[] {
  return [...permissions.byTenant]
    .flatMap(([tenantId, keys]) =>
      tenantId !== null && keys.has(permissionKey) ? [tenantId] : [],
    )
    .sort((a, b) => a - b);
}

interface MembershipLike {
  tenant_id?: number | string | null;
  status?: string;
  is_default?: boolean;
}

/**
 * The tenant whose permissions apply: the selected company when the user is
 * an active member of it; otherwise (group overview, or a company the user
 * does not belong to) the default membership, then any active one. With no
 * active membership, only group-level permissions apply.
 */
export function resolvePermissionTenant(
  selectedTenantId: number | null,
  memberships: readonly MembershipLike[] | undefined,
): number | null {
  const active = (memberships ?? []).filter(
    (membership) =>
      membership.status === "active" && membership.tenant_id != null,
  );
  const ids = active.map((membership) => Number(membership.tenant_id));
  if (selectedTenantId != null && ids.includes(selectedTenantId)) {
    return selectedTenantId;
  }
  const preferred =
    active.find((membership) => membership.is_default) ?? active[0];
  return preferred ? Number(preferred.tenant_id) : null;
}
