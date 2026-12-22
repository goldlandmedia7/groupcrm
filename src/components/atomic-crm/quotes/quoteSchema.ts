import { z } from "zod";
import {
  amount,
  optionalEmail,
  optionalPhone,
  optionalText,
  requiredText,
} from "../misc/validation/fields";

export const QUOTE_UNITS = [
  "L.S.",
  "SQM",
  "NO",
  "RMT",
  "LOT",
  "HOURS",
] as const;
export const MAX_LINE_ITEMS = 200;
export const VALIDITY_OPTIONS = [15, 30, 60, 90] as const;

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

export const quoteSchema = z.object({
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
  notes: optionalText("Terms", 2000),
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

/** Default staged schedule for UAE fit-out work; always sums to 100%. */
export const DEFAULT_MILESTONES = [
  {
    id: "ms-1",
    percentage: 10,
    description: "Advance payment on contract signing",
  },
  {
    id: "ms-2",
    percentage: 30,
    description: "On authority approvals and first fix",
  },
  {
    id: "ms-3",
    percentage: 30,
    description: "On delivery of joinery and finishes",
  },
  {
    id: "ms-4",
    percentage: 30,
    description: "On final inspection and handover",
  },
];
