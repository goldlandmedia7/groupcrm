import type { UserRow } from "./accessApi";

const activeTenantIds = (user: UserRow): number[] =>
  user.memberships
    .filter((m) => (m.status ?? "active") === "active")
    .map((m) => m.tenant_id);

/** People who can take over: active, and in every company the leaver works in. */
export const handoverCandidates = (
  leaver: UserRow,
  users: UserRow[],
): UserRow[] => {
  const needed = activeTenantIds(leaver);
  return users.filter(
    (candidate) =>
      candidate.user_id !== leaver.user_id &&
      candidate.status === "active" &&
      needed.every((tenantId) => activeTenantIds(candidate).includes(tenantId)),
  );
};
