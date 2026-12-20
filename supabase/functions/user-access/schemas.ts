import { z } from "npm:zod@^3.23.8";

// own / team / department are accepted for record-scoped modules; the database
// (crm_save_access_role, crm_save_user_permission_override) enforces which.
export const scopeSchema = z.enum([
  "own",
  "team",
  "department",
  "tenant",
  "group",
]);
export const permissionSchema = z.object({
  permission_key: z
    .string()
    .regex(
      /^[a-z][a-z0-9_-]*\.(list|show|view|create|edit|delete|export|manage)$/,
    ),
  allowed: z.boolean(),
  data_scope: scopeSchema,
});
export const roleSchema = z.object({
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
export const MAX_TEMPORARY_DAYS = 180;
export const effectiveToSchema = z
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
export const assignmentSchema = z.object({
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
export const inviteSchema = z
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
    // Set by the admin so the person can sign in straight away; they are
    // asked to choose their own at first sign-in. Never stored or logged.
    password: z
      .string()
      .min(10, "Use at least 10 characters")
      .max(72)
      .regex(/[A-Za-z]/, "Use at least one letter")
      .regex(/\d/, "Use at least one number")
      .optional(),
    send_setup_email: z.boolean().optional().default(true),
  })
  .refine((value) => value.tenant_ids.includes(value.default_tenant_id), {
    message: "The default company must be assigned",
    path: ["default_tenant_id"],
  })
  .refine((value) => value.password || value.send_setup_email, {
    message: "Set a password or send a setup email",
    path: ["password"],
  });
export const overrideSchema = z.object({
  user_id: z.string().uuid(),
  tenant_id: z.number().int().min(1).max(3).nullable().optional(),
  permission_key: permissionSchema.shape.permission_key,
  effect: z.enum(["allow", "deny"]),
  data_scope: scopeSchema,
  reason: z.string().trim().min(5).max(500),
  expires_at: z.string().datetime().nullable().optional(),
});
export const offboardSchema = z.object({
  user_id: z.string().uuid(),
  handover_to: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
});
export const decisionSchema = z.object({
  request_id: z.number().int().positive(),
  approve: z.boolean(),
  note: z.string().trim().max(500).optional().default(""),
  granted_until: effectiveToSchema,
});
export const statusSchema = z.object({
  user_id: z.string().uuid(),
  status: z.enum(["active", "suspended", "deactivated"]),
});

export const resetMfaSchema = z.object({ user_id: z.string().uuid() });
export const targetSchema = z.object({ user_id: z.string().uuid() });
