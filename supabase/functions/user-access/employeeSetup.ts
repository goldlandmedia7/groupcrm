import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import {
  requireCanManageTarget,
  requireUsersManageFor,
  type Actor,
} from "./permissions.ts";
import { targetSchema } from "./schemas.ts";

// Getting a new employee signed in, and showing what a person can do.

/** Last sign-in time per login, from Supabase Auth. */
export async function lastSignIns() {
  const result = new Map<string, string | null>();
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) throw error;
    for (const user of data.users) {
      result.set(user.id, user.last_sign_in_at ?? null);
    }
    if (data.users.length < 1000) break;
  }
  return result;
}

export async function audit(
  actor: Actor,
  targetUserId: string,
  action: string,
  details: Record<string, unknown> = {},
) {
  const { error } = await supabaseAdmin
    .from("user_access_audit_events")
    .insert({
      actor_user_id: actor.id,
      target_user_id: targetUserId,
      tenant_id: null,
      action,
      details,
    });
  if (error) throw error;
}

export async function effectiveAccess(actor: Actor, raw: unknown) {
  const input = targetSchema.parse(raw);
  await requireUsersManageFor(actor, input.user_id);
  const [access, overrides] = await Promise.all([
    supabaseAdmin.rpc("crm_user_effective_access", {
      _actor_id: actor.id,
      _user_id: input.user_id,
    }),
    supabaseAdmin
      .from("user_permission_overrides")
      .select("tenant_id,permission_key,effect,data_scope,reason,expires_at")
      .eq("user_id", input.user_id),
  ]);
  if (access.error) throw access.error;
  if (overrides.error) throw overrides.error;
  return { data: access.data || [], overrides: overrides.data || [] };
}

/**
 * The person's login, refused once they have signed in: setup links and
 * emails are only for people who have not set their password yet.
 */
export async function neverSignedInLogin(userId: string) {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error || !data?.user?.email)
    throw Object.assign(new Error("User not found."), { status: 404 });
  if (data.user.last_sign_in_at)
    throw Object.assign(
      new Error(
        'This person has already signed in. They can use "Forgot password" on the sign-in page.',
      ),
      { status: 409 },
    );
  return data.user.email;
}

export async function resendSetup(
  actor: Actor,
  raw: unknown,
  redirectTo: string | undefined,
) {
  const input = targetSchema.parse(raw);
  await requireCanManageTarget(actor, input.user_id);
  const email = await neverSignedInLogin(input.user_id);
  const { error } = await supabaseAdmin.auth.resetPasswordForEmail(email, {
    redirectTo,
  });
  if (error) throw error;
  await audit(actor, input.user_id, "user.setup_email.sent");
  return { success: true };
}

/** A one-time set-password link for the admin to pass on privately. Never logged. */
export async function setupLink(
  actor: Actor,
  raw: unknown,
  redirectTo: string | undefined,
) {
  const input = targetSchema.parse(raw);
  await requireCanManageTarget(actor, input.user_id);
  const email = await neverSignedInLogin(input.user_id);
  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo },
  });
  if (error || !data?.properties?.action_link)
    throw error ?? new Error("Could not create a setup link.");
  await audit(actor, input.user_id, "user.setup_link.created");
  return { link: data.properties.action_link };
}
