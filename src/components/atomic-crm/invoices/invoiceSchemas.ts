import { z } from "zod";
import {
  amount,
  dateOnly,
  optionalEmail,
  optionalPhone,
  optionalText,
  requiredText,
  todayInput,
} from "../misc/validation/fields";

export const PAYMENT_METHODS = [
  "bank_transfer",
  "cheque",
  "card",
  "cash",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
  card: "Card",
  cash: "Cash",
};

/** Payment against one invoice; `balanceDue` caps the amount. */
export const paymentSchema = (balanceDue: number, today = todayInput()) =>
  z.object({
    amount: amount("Payment amount", { allowZero: false }).refine(
      (value) => value <= balanceDue,
      `Payment cannot be more than the balance due (AED ${balanceDue.toLocaleString("en-AE")})`,
    ),
    method: z.enum(PAYMENT_METHODS, "Choose how the payment was made"),
    reference: requiredText("Reference", 80),
    bankName: optionalText("Bank", 120),
    paidOn: dateOnly("Payment date").refine(
      (value) => value <= today,
      "Payment date cannot be in the future",
    ),
    notes: optionalText("Notes", 1000),
  });

export type PaymentInput = z.output<ReturnType<typeof paymentSchema>>;

/** UAE Tax Registration Number: 15 digits. */
const trn = z
  .string()
  .transform((value) => value.replace(/\s/g, ""))
  .refine((value) => /^\d{15}$/.test(value), "TRN must be 15 digits");

/** The client's TRN: only VAT-registered clients have one. */
const optionalTrn = z
  .string()
  .transform((value) => value.replace(/\s/g, ""))
  .refine(
    (value) => value === "" || /^\d{15}$/.test(value),
    "Client TRN must be 15 digits",
  );

/** UAE IBAN: AE + 21 digits, spaces allowed while typing. */
const optionalIban = z
  .string()
  .transform((value) => value.replace(/\s/g, "").toUpperCase())
  .refine(
    (value) => value === "" || /^AE\d{21}$/.test(value),
    "UAE IBAN must be AE followed by 21 digits",
  );

export const invoiceSchema = (today = todayInput()) =>
  z
    .object({
      tenantId: z.coerce.number().int().min(1, "Choose the company").max(3),
      projectId: z.string(),
      quotationRef: optionalText("Quotation reference", 40),
      clientName: requiredText("Client name", 200),
      clientCompany: optionalText("Client company", 200),
      clientTrn: optionalTrn,
      clientPhone: optionalPhone,
      clientEmail: optionalEmail,
      grossAmount: amount("Invoice amount", { allowZero: false }),
      vatPercent: amount("VAT", { max: 100 }),
      retentionPercent: amount("Retention", { max: 50 }),
      issueDate: dateOnly("Issue date").refine(
        (value) => value <= today,
        "Issue date cannot be in the future",
      ),
      dueDate: dateOnly("Due date"),
      trnNumber: trn,
      bankName: optionalText("Bank name", 120),
      bankIban: optionalIban,
      notes: optionalText("Notes", 2000),
    })
    .refine((value) => value.dueDate >= value.issueDate, {
      path: ["dueDate"],
      message: "Due date cannot be before the issue date",
    });

export type InvoiceFormInput = z.input<ReturnType<typeof invoiceSchema>>;
export type InvoiceFormValues = z.output<ReturnType<typeof invoiceSchema>>;

/** Amounts as the database computes them (2-decimal rounding). */
export const invoiceTotals = (
  gross: number,
  vatPercent: number,
  retentionPercent: number,
) => {
  const round2 = (value: number) => Math.round(value * 100) / 100;
  const safeGross = Number.isFinite(gross) && gross > 0 ? gross : 0;
  const vat = round2((safeGross * (Number(vatPercent) || 0)) / 100);
  const retention = round2((safeGross * (Number(retentionPercent) || 0)) / 100);
  return { vat, retention, net: round2(safeGross + vat - retention) };
};
