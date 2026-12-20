import { z } from "npm:zod@^3.23.8";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { requireCanManageTarget, type Actor } from "./permissions.ts";

export const updateDetailsSchema = z.object({
  user_id: z.string().uuid(),
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(40).optional().default(""),
  employee_code: z.string().trim().max(40).optional().default(""),
  designation: z.string().trim().max(100).optional().default(""),
  department: z.string().trim().max(100).optional().default(""),
});

const PROFILE_FIELDS = [
  "first_name",
  "last_name",
  "phone",
  "employee_code",
  "designation",
  "department",
] as const;

const httpError = (status: number, message: string) =>
  Object.assign(new Error(message), { status });

/**
 * Edits a person's profile details (not their login email, role or companies).
 * The actor must manage users in every company the person belongs to, and be
 * a Super Admin to edit an administrator.
 * The name is written to the login's metadata too: the auth.users update
 * trigger copies it into `sales` on every sign-in, so a profile-only edit
 * would be reverted the next time the person signs in.
 */
export async function updateUserDetails(
  actor: Actor,
  raw: unknown,
): Promise<{ success: true }> {
  const input = updateDetailsSchema.parse(raw);
  await requireCanManageTarget(actor, input.user_id);

  const { data: target, error: targetError } = await supabaseAdmin
    .from("sales")
    .select(
      "user_id,first_name,last_name,phone,employee_code,designation,department",
    )
    .eq("user_id", input.user_id)
    .is("deleted_at", null)
    .maybeSingle();
  if (targetError) throw targetError;
  if (!target) throw httpError(404, "This user no longer exists.");

  const next = {
    first_name: input.first_name,
    last_name: input.last_name,
    phone: input.phone,
    employee_code: input.employee_code || null,
    designation: input.designation,
    department: input.department,
  };
  const changed = PROFILE_FIELDS.filter(
    (field) => (target[field] ?? "") !== (next[field] ?? ""),
  );
  if (changed.length === 0) return { success: true };

  const nameChanged =
    changed.includes("first_name") || changed.includes("last_name");
  if (nameChanged) {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(
      input.user_id,
      {
        user_metadata: {
          first_name: next.first_name,
          last_name: next.last_name,
        },
      },
    );
    if (error) throw error;
  }

  const { error: profileError } = await supabaseAdmin
    .from("sales")
    .update(next)
    .eq("user_id", input.user_id);
  if (profileError) {
    if (nameChanged) {
      // Put the login's name back so it matches the unchanged profile.
      await supabaseAdmin.auth.admin.updateUserById(input.user_id, {
        user_metadata: {
          first_name: target.first_name,
          last_name: target.last_name,
        },
      });
    }
    if (profileError.code === "23505") {
      throw httpError(409, "Another user already has this employee code.");
    }
    throw profileError;
  }

  const { error: auditError } = await supabaseAdmin
    .from("user_access_audit_events")
    .insert({
      actor_user_id: actor.id,
      target_user_id: input.user_id,
      tenant_id: null,
      action: "user.details_updated",
      details: { fields: changed },
    });
  if (auditError) {
    console.error("details audit insert failed", { code: auditError.code });
  }
  return { success: true };
}
