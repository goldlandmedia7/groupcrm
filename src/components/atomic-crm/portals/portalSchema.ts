import { z } from "zod";
import {
  optionalText,
  optionalUrl,
  requiredText,
} from "../misc/validation/fields";
import { OPERATING_COMPANIES, PORTAL_CATEGORIES } from "./portalMeta";
import type { AuthorityPortal } from "./types";

/**
 * Hotlines include short toll-free numbers ("800 900"), so this is looser than
 * the CRM's phone rule, which needs at least 7 digits.
 */
const hotline = z
  .string()
  .trim()
  .max(30, "Hotline must be 30 characters or fewer")
  .refine(
    (value) =>
      value === "" ||
      (/^\+?[\d\s()-]+$/.test(value) && value.replace(/\D/g, "").length >= 3),
    "Enter a number such as 800 900 or +971 4 601 9999",
  );

export const portalSchema = z.object({
  name: requiredText("Portal name", 120),
  acronym: requiredText("Short name", 12),
  url: optionalUrl.refine((value) => value !== "", "Portal link is required"),
  category: z.enum(PORTAL_CATEGORIES as [string, ...string[]]),
  hotline,
  hours: optionalText("Working hours", 80),
  description: optionalText("Description", 500),
  companies: z
    .array(z.enum(OPERATING_COMPANIES as [string, ...string[]]))
    .min(1, "Pick at least one company"),
});

export type PortalFormValues = z.output<typeof portalSchema>;

export const toAuthorityPortal = (
  values: PortalFormValues,
  id: string,
): AuthorityPortal => ({
  id,
  name: values.name,
  acronym: values.acronym.toUpperCase(),
  url: values.url,
  category: values.category as AuthorityPortal["category"],
  description: values.description,
  operating_companies:
    values.companies as AuthorityPortal["operating_companies"],
  // A team-added link has no checklist until someone writes one.
  submission_guidelines: [],
  required_documents: [],
  contact_hotline: values.hotline || undefined,
  working_hours: values.hours || undefined,
});
