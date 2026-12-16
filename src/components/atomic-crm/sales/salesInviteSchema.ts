import { z } from "zod";

export const SALES_ROLE_CHOICES = [
  { id: "sales", name: "Sales" },
  { id: "site_engineer", name: "Site Engineer" },
  { id: "designer", name: "Designer" },
  { id: "draftsman", name: "Draftsman" },
  { id: "operations", name: "Operations" },
  { id: "accountant", name: "Accountant" },
  { id: "hr", name: "HR" },
  { id: "marketing", name: "Marketing" },
  { id: "admin", name: "Admin" },
  { id: "it", name: "IT" },
  { id: "md", name: "MD / Operations" },
  { id: "viewer", name: "Viewer" },
] as const;

export const salesInviteSchema = z.object({
  first_name: z.string().trim().min(1, "First name is required").max(100),
  last_name: z.string().trim().min(1, "Last name is required").max(100),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .transform((value) => value.toLowerCase()),
  administrator: z.boolean(),
  disabled: z.boolean(),
  role_key: z
    .string()
    .refine(
      (value) => SALES_ROLE_CHOICES.some((role) => role.id === value),
      "Select a valid role",
    ),
  tenant_id: z.coerce.number().int().min(1).max(3),
});

export function validateSalesInvite(values: Record<string, unknown>) {
  const result = salesInviteSchema.safeParse(values);
  if (result.success) return {};

  return result.error.issues.reduce<Record<string, string>>((errors, issue) => {
    const field = issue.path[0];
    if (typeof field === "string" && !errors[field]) {
      errors[field] = issue.message;
    }
    return errors;
  }, {});
}
