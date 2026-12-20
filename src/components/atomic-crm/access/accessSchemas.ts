import { z } from "zod";
import { dataScopeSchema, isRecordScopedPermission } from "./scopes";

const NARROW_SCOPES = new Set(["own", "team", "department"]);
const NARROW_SCOPE_MESSAGE =
  "Own, team and department scopes apply only to contacts, deals, leads, projects, tasks, daily reports and their notes";
const scopeFitsPermission = (value: {
  permission_key: string;
  data_scope: string;
}): boolean =>
  !NARROW_SCOPES.has(value.data_scope) ||
  isRecordScopedPermission(value.permission_key);

const tenantIdSchema = z.coerce.number().int().min(1).max(3);
const permissionKeySchema = z
  .string()
  .regex(
    /^[a-z][a-z0-9_-]*\.(list|show|view|create|edit|delete|export|manage)$/,
  );

export const accessRolePermissionSchema = z
  .object({
    permission_key: permissionKeySchema,
    allowed: z.boolean(),
    data_scope: dataScopeSchema,
  })
  .refine(scopeFitsPermission, {
    message: NARROW_SCOPE_MESSAGE,
    path: ["data_scope"],
  });

export const accessRoleSchema = z.object({
  role_id: z.coerce.number().int().positive().optional(),
  role_key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{1,39}$/),
  label: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).default(""),
  tenant_id: tenantIdSchema.nullable(),
  permissions: z.array(accessRolePermissionSchema).max(300),
});

export const userAccessAssignmentSchema = z
  .object({
    user_id: z.string().uuid(),
    access_role_id: z.coerce.number().int().positive(),
    tenant_ids: z
      .array(tenantIdSchema)
      .min(1)
      .max(3)
      .refine((ids) => new Set(ids).size === ids.length),
    default_tenant_id: tenantIdSchema,
    effective_to: z.string().nullable().optional(),
  })
  .refine((value) => value.tenant_ids.includes(value.default_tenant_id), {
    message: "The default company must be one of the assigned companies",
    path: ["default_tenant_id"],
  });

/** The same rule the server applies to a password an admin sets. */
export const initialPasswordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[A-Za-z]/, "Use at least one letter")
  .regex(/\d/, "Use at least one number");

export const inviteUserAccessSchema = z.object({
  first_name: z.string().trim().min(1, "First name is required").max(100),
  last_name: z.string().trim().min(1, "Last name is required").max(100),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .transform((email) => email.toLowerCase()),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  employee_code: z.string().trim().max(40).optional().or(z.literal("")),
  designation: z.string().trim().max(100).optional().or(z.literal("")),
  department: z.string().trim().max(100).optional().or(z.literal("")),
  access_role_id: z.coerce.number().int().positive(),
  tenant_ids: z
    .array(tenantIdSchema)
    .min(1, "Assign at least one operating company")
    .max(3)
    .refine((tenantIds) => new Set(tenantIds).size === tenantIds.length, {
      message: "Operating companies must be unique",
    }),
  password: initialPasswordSchema.optional(),
  send_setup_email: z.boolean().default(true),
});

/** Profile details an admin can edit after creating the user (not email). */
export const userDetailsSchema = inviteUserAccessSchema
  .pick({
    first_name: true,
    last_name: true,
    phone: true,
    employee_code: true,
    designation: true,
    department: true,
  })
  .extend({ user_id: z.string().uuid() });

export const userAccessOverrideSchema = z
  .object({
    user_id: z.string().uuid(),
    tenant_id: tenantIdSchema.nullable().optional(),
    permission_key: permissionKeySchema,
    effect: z.enum(["allow", "deny"]),
    data_scope: dataScopeSchema,
    reason: z
      .string()
      .trim()
      .min(5, "Enter a reason (at least 5 characters)")
      .max(500),
    expires_at: z.string().datetime().nullable().optional(),
  })
  .refine(scopeFitsPermission, {
    message: NARROW_SCOPE_MESSAGE,
    path: ["data_scope"],
  });

export type InviteUserAccessInput = z.infer<typeof inviteUserAccessSchema>;
export type UserDetailsInput = z.infer<typeof userDetailsSchema>;
export type UserAccessOverrideInput = z.infer<typeof userAccessOverrideSchema>;
