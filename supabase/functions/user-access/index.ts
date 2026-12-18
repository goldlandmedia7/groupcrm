import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { z } from "npm:zod@^3.23.8";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { OptionsMiddleware, getCorsHeaders } from "../_shared/cors.ts";
import { createErrorResponse } from "../_shared/utils.ts";
import { AuthMiddleware, UserMiddleware } from "../_shared/authentication.ts";
import { getUserSale } from "../_shared/getUserSale.ts";
import { readBearerToken } from "../_shared/authToken.ts";
import {
  MFA_REQUIRED_MESSAGE,
  isMfaSatisfied,
  readTokenAal,
} from "../_shared/mfaPolicy.ts";

// own / team / department are accepted for record-scoped modules; the database
// (crm_save_access_role, crm_save_user_permission_override) enforces which.
const scopeSchema = z.enum(["own", "team", "department", "tenant", "group"]);
const permissionSchema = z.object({
  permission_key: z
    .string()
    .regex(
      /^[a-z][a-z0-9_-]*\.(list|show|view|create|edit|delete|export|manage)$/,
    ),
  allowed: z.boolean(),
  data_scope: scopeSchema,
});
const roleSchema = z.object({
  role_id: z.number().int().positive().optional(),
  tenant_id: z.number().int().min(1).max(3).nullable().optional(),
  role_key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{1,39}$/),
  label: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).default(""),
  permissions: z.array(permissionSchema).max(300),
});
const MAX_TEMPORARY_DAYS = 180;
const effectiveToSchema = z
  .string()
  .datetime({ offset: true })
  .nullable()
  .optional()
  .refine((value) => {
    if (!value) return true;
    const end = new Date(value).getTime();
    return (
      end > Date.now() && end <= Date.now() + MAX_TEMPORARY_DAYS * 86_400_000
    );
  }, `Temporary access must end within the next ${MAX_TEMPORARY_DAYS} days`);
const assignmentSchema = z.object({
  effective_to: effectiveToSchema,
  user_id: z.string().uuid(),
  access_role_id: z.number().int().positive(),
  tenant_ids: z
    .array(z.number().int().min(1).max(3))
    .min(1)
    .max(3)
    .refine((ids) => new Set(ids).size === ids.length),
  default_tenant_id: z.number().int().min(1).max(3),
});
const inviteSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .transform((value) => value.toLowerCase()),
    first_name: z.string().trim().min(1).max(100),
    last_name: z.string().trim().min(1).max(100),
    phone: z.string().trim().max(40).optional().default(""),
    employee_code: z.string().trim().max(40).optional().default(""),
    designation: z.string().trim().max(100).optional().default(""),
    department: z.string().trim().max(100).optional().default(""),
    access_role_id: z.number().int().positive(),
    tenant_ids: z
      .array(z.number().int().min(1).max(3))
      .min(1)
      .max(3)
      .refine((ids) => new Set(ids).size === ids.length),
    default_tenant_id: z.number().int().min(1).max(3),
  })
  .refine((value) => value.tenant_ids.includes(value.default_tenant_id), {
    message: "The default company must be assigned",
    path: ["default_tenant_id"],
  });
const overrideSchema = z.object({
  user_id: z.string().uuid(),
  tenant_id: z.number().int().min(1).max(3).nullable().optional(),
  permission_key: permissionSchema.shape.permission_key,
  effect: z.enum(["allow", "deny"]),
  data_scope: scopeSchema,
  reason: z.string().trim().min(5).max(500),
  expires_at: z.string().datetime().nullable().optional(),
});
const offboardSchema = z.object({
  user_id: z.string().uuid(),
  handover_to: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
});
const decisionSchema = z.object({
  request_id: z.number().int().positive(),
  approve: z.boolean(),
  note: z.string().trim().max(500).optional().default(""),
  granted_until: effectiveToSchema,
});
const statusSchema = z.object({
  user_id: z.string().uuid(),
  status: z.enum(["active", "suspended", "deactivated"]),
});

const resetMfaSchema = z.object({ user_id: z.string().uuid() });

type Actor = { id: string; email?: string };

async function can(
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

/**
 * Admins (anyone who can manage users or roles, or read the access audit)
 * must have passed the second sign-in step before any privileged action.
 */
async function requireStrongAuth(actor: Actor, aal: string | null) {
  const { data, error } = await supabaseAdmin.rpc("crm_requires_mfa", {
    _user_id: actor.id,
  });
  if (error) throw error;
  if (!isMfaSatisfied(data === true, aal)) {
    throw Object.assign(new Error(MFA_REQUIRED_MESSAGE), { status: 403 });
  }
}

async function requirePermission(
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

async function accessContext(actor: Actor) {
  const { data: memberships, error: membershipError } = await supabaseAdmin
    .from("tenant_memberships")
    .select("tenant_id,is_default")
    .eq("user_id", actor.id)
    .eq("status", "active");
  if (membershipError) throw membershipError;
  const groupAdmin = await can(actor.id, "users.manage", null);
  const memberTenantIds = [
    ...new Set((memberships || []).map((item) => item.tenant_id)),
  ];
  const manageable = groupAdmin
    ? memberTenantIds
    : (
        await Promise.all(
          memberTenantIds.map(async (id) =>
            (await can(actor.id, "users.manage", id)) ? id : null,
          ),
        )
      ).filter((id): id is number => id !== null);
  const canManageRoles =
    (await can(actor.id, "roles.manage", null)) ||
    (
      await Promise.all(
        manageable.map((id) => can(actor.id, "roles.manage", id)),
      )
    ).some(Boolean);
  let tenantQuery = supabaseAdmin
    .from("tenants")
    .select("id,name")
    .eq("active", true);
  if (!groupAdmin) tenantQuery = tenantQuery.in("id", manageable);
  const { data: tenantRows, error: tenantError } = await tenantQuery;
  if (tenantError) throw tenantError;
  return {
    actor_user_id: actor.id,
    tenants: tenantRows || [],
    default_tenant_id:
      memberships?.find((membership) => membership.is_default)?.tenant_id ??
      manageable[0] ??
      null,
    can_manage_roles: canManageRoles,
  };
}

async function inviteUser(actor: Actor, raw: unknown) {
  const input = inviteSchema.parse(raw);
  for (const tenantId of input.tenant_ids)
    await requirePermission(actor, "users.manage", tenantId);
  const { data: existing, error: existingError } = await supabaseAdmin
    .from("sales")
    .select("id")
    .ilike("email", input.email)
    .is("deleted_at", null)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing)
    throw Object.assign(
      new Error("A CRM user already has this email address."),
      { status: 409 },
    );

  const userId = crypto.randomUUID();
  const { error: invitationError } = await supabaseAdmin
    .from("user_invitations")
    .insert({ user_id: userId });
  if (invitationError) throw invitationError;
  const { data: created, error: createError } =
    await supabaseAdmin.auth.admin.createUser({
      id: userId,
      email: input.email,
      email_confirm: false,
      user_metadata: {
        first_name: input.first_name,
        last_name: input.last_name,
      },
    });
  if (createError || !created.user) {
    await supabaseAdmin.from("user_invitations").delete().eq("user_id", userId);
    if (createError?.code === "email_exists") {
      throw Object.assign(
        new Error("An account with this email already exists."),
        { status: 409 },
      );
    }
    throw createError ?? new Error("Could not create the account.");
  }
  const { error: profileError } = await supabaseAdmin
    .from("sales")
    .update({
      phone: input.phone,
      employee_code: input.employee_code || null,
      designation: input.designation,
      department: input.department,
      created_by: actor.id,
    })
    .eq("user_id", userId);
  if (profileError) {
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      ban_duration: "87600h",
    });
    await supabaseAdmin
      .from("sales")
      .update({ status: "suspended", disabled: true })
      .eq("user_id", userId);
    throw profileError;
  }
  const { error: assignmentError } = await supabaseAdmin.rpc(
    "crm_assign_user_access",
    {
      _actor_id: actor.id,
      _target_user_id: userId,
      _access_role_id: input.access_role_id,
      _tenant_ids: input.tenant_ids,
      _default_tenant_id: input.default_tenant_id,
    },
  );
  if (assignmentError) {
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      ban_duration: "87600h",
    });
    await supabaseAdmin
      .from("sales")
      .update({ status: "suspended", disabled: true })
      .eq("user_id", userId);
    throw assignmentError;
  }
  const { error: emailError } = await supabaseAdmin.auth.resetPasswordForEmail(
    input.email,
  );
  if (emailError) {
    return {
      user_id: userId,
      email_sent: false,
      message:
        "The account was created, but the password setup email could not be sent. Resend it from the user record.",
    };
  }
  return { user_id: userId, email_sent: true };
}

async function listUsers(actor: Actor, search: string) {
  const groupAdmin = await can(actor.id, "users.manage", null);
  const { data: actorMemberships, error: actorMembershipError } =
    await supabaseAdmin
      .from("tenant_memberships")
      .select("tenant_id")
      .eq("user_id", actor.id)
      .eq("status", "active");
  if (actorMembershipError) throw actorMembershipError;
  const permitted = groupAdmin
    ? []
    : await Promise.all(
        (actorMemberships || []).map(async ({ tenant_id }) =>
          (await can(actor.id, "users.manage", tenant_id)) ? tenant_id : null,
        ),
      );
  const tenantIds = permitted.filter((id): id is number => id !== null);
  if (!groupAdmin && tenantIds.length === 0)
    throw Object.assign(
      new Error("You do not have permission to manage users."),
      { status: 403 },
    );
  let visibleUserIds: string[] | null = null;
  if (!groupAdmin) {
    const { data: allowedUsers, error: allowedUsersError } = await supabaseAdmin
      .from("tenant_memberships")
      .select("user_id")
      .eq("status", "active")
      .in("tenant_id", tenantIds);
    if (allowedUsersError) throw allowedUsersError;
    visibleUserIds = [
      ...new Set((allowedUsers || []).map(({ user_id }) => user_id)),
    ];
    if (visibleUserIds.length === 0) return { data: [], total: 0 };
  }
  let query = supabaseAdmin
    .from("sales")
    .select(
      "id,user_id,first_name,last_name,email,phone,employee_code,designation,department,administrator,disabled,status",
      { count: "exact" },
    )
    .is("deleted_at", null)
    .order("first_name", { ascending: true })
    .limit(500);
  if (visibleUserIds) query = query.in("user_id", visibleUserIds);
  const normalizedSearch = search
    .trim()
    .replace(/[^\p{L}\p{N}@._+\- ]/gu, " ")
    .slice(0, 80);
  if (normalizedSearch) {
    query = query.or(
      `first_name.ilike.%${normalizedSearch}%,last_name.ilike.%${normalizedSearch}%,email.ilike.%${normalizedSearch}%`,
    );
  }
  const { data: users, error } = await query;
  if (error) throw error;
  const userIds = (users || []).map((user) => user.user_id);
  if (!userIds.length) return { data: [], total: 0 };

  let membershipQuery = supabaseAdmin
    .from("tenant_memberships")
    .select(
      "id,user_id,tenant_id,status,access_role_id,is_default,is_temporary,effective_from,effective_to",
    )
    .in("user_id", userIds);
  if (visibleUserIds)
    membershipQuery = membershipQuery.in("tenant_id", tenantIds);
  const [
    { data: memberships, error: membershipError },
    { data: roles, error: rolesError },
  ] = await Promise.all([
    membershipQuery,
    supabaseAdmin
      .from("access_roles")
      .select("id,role_key,label,tenant_id,is_system,is_active"),
  ]);
  if (membershipError) throw membershipError;
  if (rolesError) throw rolesError;
  const roleById = new Map((roles || []).map((role) => [role.id, role]));
  const membershipsByUser = new Map<string, unknown[]>();
  for (const membership of memberships || []) {
    const current = membershipsByUser.get(membership.user_id) || [];
    current.push({
      ...membership,
      access_role: roleById.get(membership.access_role_id) || null,
    });
    membershipsByUser.set(membership.user_id, current);
  }
  return {
    data: (users || []).map((user) => ({
      ...user,
      memberships: membershipsByUser.get(user.user_id) || [],
    })),
    total: users?.length || 0,
  };
}

async function listRoles(actor: Actor, tenantId: number | null) {
  let permittedTenantIds: number[] | null = null;
  if (tenantId !== null)
    await requirePermission(actor, "users.manage", tenantId);
  else if (!(await can(actor.id, "users.manage", null))) {
    const { data: actorMemberships, error: membershipError } =
      await supabaseAdmin
        .from("tenant_memberships")
        .select("tenant_id")
        .eq("user_id", actor.id)
        .eq("status", "active");
    if (membershipError) throw membershipError;
    const permitted = await Promise.all(
      (actorMemberships || []).map(async ({ tenant_id }) =>
        (await can(actor.id, "users.manage", tenant_id)) ? tenant_id : null,
      ),
    );
    permittedTenantIds = permitted.filter((id): id is number => id !== null);
    if (!permittedTenantIds.length)
      throw Object.assign(
        new Error("You do not have permission to manage roles."),
        { status: 403 },
      );
  }
  let query = supabaseAdmin
    .from("access_roles")
    .select(
      "id,role_key,label,description,tenant_id,is_system,is_active,updated_at",
    )
    .eq("is_active", true)
    .order("label", { ascending: true });
  query =
    tenantId !== null
      ? query.or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
      : permittedTenantIds
        ? query.or(
            `tenant_id.is.null,tenant_id.in.(${permittedTenantIds.join(",")})`,
          )
        : query;
  const { data: roles, error } = await query;
  if (error) throw error;
  const roleIds = (roles || []).map((role) => role.id);
  const { data: grants, error: grantsError } = roleIds.length
    ? await supabaseAdmin
        .from("access_role_permissions")
        .select("role_id,permission_key,allowed,data_scope")
        .in("role_id", roleIds)
    : { data: [], error: null };
  if (grantsError) throw grantsError;
  const grantsByRole = new Map<number, unknown[]>();
  for (const grant of grants || []) {
    const current = grantsByRole.get(grant.role_id) || [];
    current.push(grant);
    grantsByRole.set(grant.role_id, current);
  }
  return (roles || []).map((role) => ({
    ...role,
    permissions: grantsByRole.get(role.id) || [],
  }));
}

async function saveRole(actor: Actor, raw: unknown) {
  const input = roleSchema.parse(raw);
  await requirePermission(actor, "roles.manage", input.tenant_id ?? null);
  const { data, error } = await supabaseAdmin.rpc("crm_save_access_role", {
    _actor_id: actor.id,
    _role_id: input.role_id ?? null,
    _tenant_id: input.tenant_id ?? null,
    _role_key: input.role_key,
    _label: input.label,
    _description: input.description,
    _permissions: input.permissions,
  });
  if (error) throw error;
  return { id: data };
}

async function assignUser(actor: Actor, raw: unknown) {
  const input = assignmentSchema.parse(raw);
  if (input.user_id === actor.id) {
    throw Object.assign(new Error("You cannot change your own access."), {
      status: 403,
    });
  }
  if (!input.tenant_ids.includes(input.default_tenant_id)) {
    throw Object.assign(
      new Error("The default company must be one of the assigned companies."),
      { status: 400 },
    );
  }
  for (const tenantId of input.tenant_ids)
    await requirePermission(actor, "users.manage", tenantId);

  const { error } = await supabaseAdmin.rpc("crm_assign_user_access", {
    _actor_id: actor.id,
    _target_user_id: input.user_id,
    _access_role_id: input.access_role_id,
    _tenant_ids: input.tenant_ids,
    _default_tenant_id: input.default_tenant_id,
  });
  if (error) throw error;
  const { error: windowError } = await supabaseAdmin.rpc(
    "crm_set_membership_window",
    {
      _actor_id: actor.id,
      _user_id: input.user_id,
      _tenant_ids: input.tenant_ids,
      _effective_to: input.effective_to ?? null,
    },
  );
  if (windowError) throw windowError;
  return { success: true };
}

/** Removes every session and refresh token so no device stays signed in. */
async function revokeSessions(userId: string, removeFactors = false) {
  const { error } = await supabaseAdmin.rpc("crm_revoke_user_sessions", {
    _user_id: userId,
    _remove_factors: removeFactors,
  });
  if (error) throw error;
}

async function offboardingPreview(actor: Actor, raw: unknown) {
  const userId = z
    .string()
    .uuid()
    .parse((raw as { user_id?: unknown }).user_id);
  const { data, error } = await supabaseAdmin.rpc("crm_offboarding_preview", {
    _actor_id: actor.id,
    _user_id: userId,
  });
  if (error) throw error;
  return { data };
}

async function offboardUser(actor: Actor, raw: unknown) {
  const input = offboardSchema.parse(raw);
  if (input.user_id === actor.id) {
    throw Object.assign(new Error("You cannot offboard yourself."), {
      status: 403,
    });
  }
  // The database does the permission checks, the handover and the status
  // change in one transaction; only then is the auth account locked.
  const { data, error } = await supabaseAdmin.rpc("crm_offboard_user", {
    _actor_id: actor.id,
    _user_id: input.user_id,
    _handover_to: input.handover_to,
    _reason: input.reason,
  });
  if (error) throw error;
  const { error: banError } = await supabaseAdmin.auth.admin.updateUserById(
    input.user_id,
    { ban_duration: "87600h" },
  );
  if (banError) throw banError;
  await revokeSessions(input.user_id, true);
  return { success: true, moved: data };
}

async function decideAccessRequest(actor: Actor, raw: unknown) {
  const input = decisionSchema.parse(raw);
  const { error } = await supabaseAdmin.rpc("crm_decide_access_request", {
    _actor_id: actor.id,
    _request_id: input.request_id,
    _approve: input.approve,
    _note: input.note,
    _granted_until: input.granted_until ?? null,
  });
  if (error) throw error;
  return { success: true };
}

async function saveOverride(actor: Actor, raw: unknown) {
  const input = overrideSchema.parse(raw);
  const tenantId = input.tenant_id ?? null;
  await requirePermission(actor, "users.manage", tenantId);
  if (input.user_id === actor.id && input.effect === "allow") {
    throw Object.assign(
      new Error("You cannot grant yourself an access override."),
      { status: 403 },
    );
  }
  if (input.effect === "allow") {
    if (!(await can(actor.id, input.permission_key, tenantId))) {
      throw Object.assign(
        new Error("You cannot grant a permission you do not hold."),
        { status: 403 },
      );
    }
  }
  const { data, error } = await supabaseAdmin.rpc(
    "crm_save_user_permission_override",
    {
      _actor_id: actor.id,
      _user_id: input.user_id,
      _tenant_id: tenantId,
      _permission_key: input.permission_key,
      _effect: input.effect,
      _data_scope: input.data_scope,
      _reason: input.reason,
      _expires_at: input.expires_at ?? null,
    },
  );
  if (error) throw error;
  return { success: true, id: data };
}

/** The actor needs users.manage in every company the target belongs to. */
async function requireUsersManageFor(actor: Actor, userId: string) {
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

async function setUserStatus(actor: Actor, raw: unknown) {
  const input = statusSchema.parse(raw);
  if (input.user_id === actor.id) {
    throw Object.assign(
      new Error("You cannot change your own account status."),
      { status: 403 },
    );
  }
  const { data: target, error: targetError } = await supabaseAdmin
    .from("sales")
    .select("user_id,status,disabled")
    .eq("user_id", input.user_id)
    .maybeSingle();
  if (targetError) throw targetError;
  if (!target)
    throw Object.assign(new Error("User not found."), { status: 404 });
  await requireUsersManageFor(actor, input.user_id);
  const wasDisabled =
    target.disabled ||
    target.status === "suspended" ||
    target.status === "deactivated";
  const willDisable = input.status !== "active";
  const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(
    input.user_id,
    { ban_duration: willDisable ? "87600h" : "none" },
  );
  if (authError) throw authError;
  const { error } = await supabaseAdmin.rpc("crm_set_user_access_status", {
    _actor_id: actor.id,
    _user_id: input.user_id,
    _status: input.status,
  });
  if (error) {
    await supabaseAdmin.auth.admin.updateUserById(input.user_id, {
      ban_duration: wasDisabled ? "87600h" : "none",
    });
    throw error;
  }
  if (willDisable) await revokeSessions(input.user_id);
  return { success: true };
}

/**
 * Removes a person's authenticator and signs them out everywhere, so they
 * can enrol again at their next sign-in (lost or replaced phone).
 */
async function resetMfa(actor: Actor, raw: unknown) {
  const input = resetMfaSchema.parse(raw);
  if (input.user_id === actor.id) {
    throw Object.assign(
      new Error(
        "You cannot reset your own two-step login here. Use Profile, Security instead.",
      ),
      { status: 403 },
    );
  }
  await requireUsersManageFor(actor, input.user_id);
  await revokeSessions(input.user_id, true);
  const { error } = await supabaseAdmin
    .from("user_access_audit_events")
    .insert({
      actor_user_id: actor.id,
      target_user_id: input.user_id,
      tenant_id: null,
      action: "mfa_reset",
      details: {},
    });
  if (error) throw error;
  return { success: true };
}

async function handleRequest(req: Request, actor: Actor, aal: string | null) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof body.action !== "string") {
    return createErrorResponse(400, "Invalid access management request.");
  }
  try {
    if (body.action !== "context") await requireStrongAuth(actor, aal);
    switch (body.action) {
      case "context":
        return Response.json(await accessContext(actor), {
          headers: getCorsHeaders(req),
        });
      case "list_users": {
        const result = await listUsers(
          actor,
          typeof body.search === "string" ? body.search : "",
        );
        return Response.json(result, { headers: getCorsHeaders(req) });
      }
      case "invite_user":
        return Response.json(await inviteUser(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "list_roles": {
        const tenantId =
          body.tenant_id == null
            ? null
            : z.number().int().min(1).max(3).parse(body.tenant_id);
        const [roles, permissions] = await Promise.all([
          listRoles(actor, tenantId),
          supabaseAdmin
            .from("access_permissions")
            .select("permission_key,module,action,description")
            .order("module")
            .order("action"),
        ]);
        if (permissions.error) throw permissions.error;
        return Response.json(
          { roles, permissions: permissions.data || [] },
          { headers: getCorsHeaders(req) },
        );
      }
      case "save_role":
        return Response.json(await saveRole(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "assign_user":
        return Response.json(await assignUser(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "set_user_status":
        return Response.json(await setUserStatus(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "offboarding_preview":
        return Response.json(await offboardingPreview(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "offboard_user":
        return Response.json(await offboardUser(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "decide_access_request":
        return Response.json(await decideAccessRequest(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "reset_mfa":
        return Response.json(await resetMfa(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "save_override":
        return Response.json(await saveOverride(actor, body), {
          headers: getCorsHeaders(req),
        });
      case "list_audit": {
        const tenantId =
          body.tenant_id == null
            ? null
            : z.number().int().min(1).max(3).parse(body.tenant_id);
        if (tenantId !== null)
          await requirePermission(actor, "audit.list", tenantId);
        let allowedTenantIds: number[] | null = null;
        if (tenantId === null && !(await can(actor.id, "audit.list", null))) {
          const { data: memberships, error: membershipError } =
            await supabaseAdmin
              .from("tenant_memberships")
              .select("tenant_id")
              .eq("user_id", actor.id)
              .eq("status", "active");
          if (membershipError) throw membershipError;
          const allowed = await Promise.all(
            (memberships || []).map(async ({ tenant_id }) =>
              (await can(actor.id, "audit.list", tenant_id)) ? tenant_id : null,
            ),
          );
          allowedTenantIds = [
            ...new Set(allowed.filter((id): id is number => id !== null)),
          ];
          if (!allowedTenantIds.length)
            throw Object.assign(
              new Error("You do not have permission to view the audit log."),
              { status: 403 },
            );
        }
        let query = supabaseAdmin
          .from("user_access_audit_events")
          .select(
            "id,actor_user_id,target_user_id,tenant_id,action,details,created_at",
          )
          .order("created_at", { ascending: false })
          .limit(200);
        if (tenantId !== null) query = query.eq("tenant_id", tenantId);
        if (allowedTenantIds) query = query.in("tenant_id", allowedTenantIds);
        if (body.user_id)
          query = query.eq(
            "target_user_id",
            z.string().uuid().parse(body.user_id),
          );
        const { data, error } = await query;
        if (error) throw error;
        return Response.json(
          { data: data || [] },
          { headers: getCorsHeaders(req) },
        );
      }
      default:
        return createErrorResponse(
          400,
          "Unsupported access management action.",
        );
    }
  } catch (error) {
    const status =
      typeof error === "object" && error !== null && "status" in error
        ? Number((error as { status: unknown }).status) || 400
        : 400;
    const message =
      error instanceof Error
        ? error.message
        : "Access management request failed.";
    return createErrorResponse(status, message);
  }
}

Deno.serve((req: Request) =>
  OptionsMiddleware(req, async (request) =>
    AuthMiddleware(request, async (authenticatedRequest) =>
      UserMiddleware(authenticatedRequest, async (user) => {
        const actor = await getUserSale(user);
        if (
          !actor ||
          actor.disabled ||
          actor.status === "suspended" ||
          actor.status === "deactivated"
        ) {
          return createErrorResponse(403, "Active CRM account required.");
        }
        // AuthMiddleware has verified this token with the Auth API.
        const bearer = readBearerToken(
          authenticatedRequest.headers.get("Authorization"),
        );
        const aal = bearer.ok ? readTokenAal(bearer.token) : null;
        return handleRequest(authenticatedRequest, user, aal);
      }),
    ),
  ),
);
