import { z } from "zod";
import {
  amount,
  isDateOnly,
  optionalEmail,
  optionalPhone,
  optionalText,
  requiredText,
} from "../misc/validation/fields";
import { scheduleProblem } from "./paymentSchedule";

export const QUOTE_UNITS = [
  "L.S.",
  "SQM",
  "NO",
  "RMT",
  "LOT",
  "HOURS",
] as const;
export const MAX_LINE_ITEMS = 200;
export const MAX_SECTION_ITEMS = 100;
export const MAX_MILESTONES = 20;
export const VALIDITY_OPTIONS = [15, 30, 60, 90] as const;
export const PROJECT_CATEGORIES = [
  "Authority Approvals",
  "Interior Fit-out",
  "MEP",
  "Civil Works",
  "Maintenance",
] as const;

const lineItemSchema = z.object({
  id: z.string(),
  description: requiredText("Description", 500),
  unit: z.enum(QUOTE_UNITS, "Choose a unit"),
  quantity: amount("Quantity", { allowZero: false, max: 1_000_000 }),
  unit_price: amount("Rate"),
});

const optionalTrn = z
  .string()
  .transform((value) => value.replace(/\s/g, ""))
  .refine(
    (value) => value === "" || /^\d{15}$/.test(value),
    "TRN must be 15 digits",
  );

const sectionItemSchema = z.object({
  id: z.string(),
  text: requiredText("Item text", 2000),
  note: optionalText("Note", 1000),
});

const milestoneSchema = z
  .object({
    id: z.string(),
    type: z.enum(["percentage", "fixed"]),
    value: amount("Amount"),
    description: requiredText("Milestone description", 500),
    dueDate: z
      .string()
      .refine((v) => v === "" || isDateOnly(v), "Enter a valid date"),
  })
  .refine((m) => m.type === "fixed" || m.value <= 100, {
    message: "A percentage cannot be more than 100",
    path: ["value"],
  });

/**
 * A quotation number typed in by hand, e.g. "GLE-412-NOV-2026" from a Word or
 * Excel quote. Empty means the system numbers it. Matches the database rule.
 */
export const QUOTE_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$/;

const baseQuoteSchema = z.object({
  quoteNumber: z
    .string()
    .trim()
    .max(40, "The quotation number can be at most 40 characters")
    .refine(
      (v) => v === "" || QUOTE_NUMBER_PATTERN.test(v),
      "Use letters, numbers, spaces, dashes, dots or slashes",
    )
    .default(""),
  tenantId: z.coerce.number().int().min(1, "Choose the company").max(3),
  /** Lead (enquiry) the quote is sent to; empty for none. */
  dealId: z.string(),
  validDays: z.coerce
    .number()
    .int()
    .min(1, "Validity must be at least 1 day")
    .max(365, "Validity cannot be more than 365 days"),
  clientName: requiredText("Client name", 200),
  clientCompany: optionalText("Client organisation", 200),
  clientPhone: optionalPhone,
  clientEmail: optionalEmail,
  trnNumber: optionalTrn,
  lineItems: z
    .array(lineItemSchema)
    .min(1, "Add at least one line item")
    .max(
      MAX_LINE_ITEMS,
      `A quotation can have at most ${MAX_LINE_ITEMS} items`,
    ),
  notes: optionalText("Additional conditions", 2000),
  issueDate: z.string().refine(isDateOnly, "Enter a valid quotation date"),
  projectName: optionalText("Project name", 200),
  projectLocation: optionalText("Location", 200),
  projectCategory: optionalText("Category", 100),
  scopeTitle: optionalText("Scope heading", 200),
  scopeStyle: z.enum(["bullet", "numbered"]),
  scopeItems: z
    .array(sectionItemSchema)
    .max(MAX_SECTION_ITEMS, `At most ${MAX_SECTION_ITEMS} scope items`),
  exclusionItems: z
    .array(sectionItemSchema)
    .max(MAX_SECTION_ITEMS, `At most ${MAX_SECTION_ITEMS} exclusions`),
  vatPercent: amount("VAT", { max: 100 }),
  milestones: z
    .array(milestoneSchema)
    .max(MAX_MILESTONES, `At most ${MAX_MILESTONES} payment milestones`),
});

export const quoteSchema = baseQuoteSchema.superRefine((values, ctx) => {
  const { total } = quoteTotals(values.lineItems, values.vatPercent / 100);
  const problem = scheduleProblem(
    values.milestones.map((m) => ({
      type: m.type,
      percentage: m.type === "percentage" ? m.value : 0,
      fixed_amount: m.type === "fixed" ? m.value : 0,
    })),
    total,
  );
  if (problem)
    ctx.addIssue({ code: "custom", message: problem, path: ["milestones"] });
});

export type QuoteFormInput = z.input<typeof quoteSchema>;
export type QuoteFormValues = z.output<typeof quoteSchema>;

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Line total as the database computes it. Invalid input counts as 0. */
export const lineTotal = (quantity: unknown, unitPrice: unknown): number => {
  const qty = Number(quantity);
  const price = Number(unitPrice);
  return Number.isFinite(qty) && Number.isFinite(price) && qty > 0 && price >= 0
    ? round2(qty * price)
    : 0;
};

export const quoteTotals = (
  items: { quantity: unknown; unit_price: unknown }[],
  vatRate = 0.05,
) => {
  const subtotal = round2(
    items.reduce(
      (sum, item) => sum + lineTotal(item.quantity, item.unit_price),
      0,
    ),
  );
  const vat = round2(subtotal * vatRate);
  return { subtotal, vat, total: round2(subtotal + vat) };
};
