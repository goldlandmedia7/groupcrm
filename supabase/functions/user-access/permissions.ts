import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";

// Permission checks shared by every user-access action.

export type Actor = { id: string; email?: string };

export async function can(
  actorId: string,
  permission: string,
  tenantId: number | null,
) {
  const { data, error } = await supabaseAdmin.rpc("crm_has_permission", {
    _user_id: actorId,
    _permission_key: permission,
    _tenant_id: tenantId,
  });
  if (error) throw error;
  return data === true;
}
export async function requirePermission(
  actor: Actor,
  permission: string,
  tenantId: number | null,
) {
  if (!(await can(actor.id, permission, tenantId))) {
    throw Object.assign(
      new Error("You do not have permission to manage this access."),
      { status: 403 },
    );
  }
}

/** The actor needs users.manage in every company the target belongs to. */
export async function requireUsersManageFor(actor: Actor, userId: string) {
  const { data: memberships, error: membershipsError } = await supabaseAdmin
    .from("tenant_memberships")
    .select("tenant_id")
    .eq("user_id", userId)
    .eq("status", "active");
  if (membershipsError) throw membershipsError;
  if (memberships?.length) {
    for (const membership of memberships) {
      await requirePermission(actor, "users.manage", membership.tenant_id);
    }
  } else {
    await requirePermission(actor, "users.manage", null);
  }
}

export async function isSuperAdmin(userId: string) {
  const { data, error } = await supabaseAdmin.rpc("crm_is_super_admin", {
    _user_id: userId,
  });
  if (error) throw error;
  return data === true;
}

/**
 * users.manage over every company of the person, and a Super Admin when the
 * person is an admin: a Company Admin cannot act on another admin.
 */
export async function requireCanManageTarget(actor: Actor, userId: string) {
  await requireUsersManageFor(actor, userId);
  const { data: targetIsAdmin, error } = await supabaseAdmin.rpc(
    "crm_holds_admin_grant",
    { _user_id: userId },
  );
  if (error) throw error;
  if (targetIsAdmin === true && !(await isSuperAdmin(actor.id))) {
    throw Object.assign(
      new Error("Only a Super Admin can manage an administrator."),
      { status: 403 },
    );
  }
}
