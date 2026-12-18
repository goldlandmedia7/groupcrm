import type { AccessRole } from "./accessApi";

export type Grant = AccessRole["permissions"][number];
export type PermissionDefinition = {
  permission_key: string;
  module: string;
  action: string;
  description: string;
};
export type GrantUpdate = Grant;

export const groupByModule = (
  permissions: PermissionDefinition[],
): Array<[string, PermissionDefinition[]]> => {
  const groups = new Map<string, PermissionDefinition[]>();
  for (const permission of permissions) {
    groups.set(permission.module, [
      ...(groups.get(permission.module) ?? []),
      permission,
    ]);
  }
  return [...groups.entries()];
};

/** Returns a new grant list with the updates applied (by permission key). */
export const applyGrantUpdates = (
  grants: Grant[],
  updates: GrantUpdate[],
): Grant[] => {
  const byKey = new Map(
    updates.map((update) => [update.permission_key, update]),
  );
  const kept = grants.map((grant) => byKey.get(grant.permission_key) ?? grant);
  const added = updates.filter(
    (update) =>
      !grants.some((grant) => grant.permission_key === update.permission_key),
  );
  return [...kept, ...added];
};
