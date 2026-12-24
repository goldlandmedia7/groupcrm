import type { Quotation, QuoteSectionItem, QuoteTermsSnapshot } from "../types";
import { addDaysInput, todayInput } from "../misc/validation/fields";
import { summarizeSchedule } from "./paymentSchedule";
import {
  QUOTE_UNITS,
  lineTotal,
  quoteTotals,
  type QuoteFormInput,
  type QuoteFormValues,
} from "./quoteSchema";

export type NewQuotation = Omit<
  Quotation,
  "id" | "created_at" | "updated_at" | "quote_number" | "operating_company"
> & {
  /** A number typed in by hand; left out, the server numbers it (or keeps it). */
  quote_number?: string;
};

export type LineDraft = QuoteFormInput["lineItems"][number];
export type SectionItemDraft = QuoteFormInput["scopeItems"][number];
export type MilestoneDraft = QuoteFormInput["milestones"][number];

export const DEFAULT_VAT_PERCENT = 5;

let counter = 0;
const uid = (prefix: string) => `${prefix}-${Date.now()}-${counter++}`;

export const newLine = (description = ""): LineDraft => ({
  id: uid("item"),
  description,
  unit: "L.S.",
  quantity: "1",
  unit_price: "",
});

export const newSectionItem = (text = ""): SectionItemDraft => ({
  id: uid("entry"),
  text,
  note: "",
});

export const newMilestone = (
  value = "",
  description = "",
  type: MilestoneDraft["type"] = "percentage",
): MilestoneDraft => ({
  id: uid("ms"),
  type,
  value,
  description,
  dueDate: "",
});

/**
 * A new quotation starts empty: no scope, exclusions or prices from earlier
 * quotations. One service-charge line and a 50/50 schedule are only a start.
 */
export const emptyQuoteValues = (tenantId: number): QuoteFormInput => ({
  quoteNumber: "",
  tenantId,
  dealId: "",
  validDays: 30,
  clientName: "",
  clientCompany: "",
  clientPhone: "",
  clientEmail: "",
  trnNumber: "",
  lineItems: [newLine("Service charge for the above-mentioned scope")],
  notes: "",
  issueDate: todayInput(),
  projectName: "",
  projectLocation: "",
  projectCategory: "",
  scopeTitle: "",
  scopeStyle: "bullet",
  scopeItems: [],
  exclusionItems: [],
  vatPercent: String(DEFAULT_VAT_PERCENT),
  milestones: [
    newMilestone("50", "Advance upon order"),
    newMilestone("50", "Balance upon authority approval"),
  ],
});

/** A yyyy-mm-dd date as local midnight, so adding days never shifts a day. */
export const localDate = (value: string) => new Date(`${value}T00:00:00`);

const daysBetween = (from: string, to: string) =>
  Math.round(
    (localDate(to).getTime() - localDate(from).getTime()) / 86_400_000,
  );

const toDrafts = (items: QuoteSectionItem[] | undefined, prefix: string) =>
  (items ?? []).map((item, index) => ({
    id: item.id || `${prefix}-${index}`,
    text: item.text ?? "",
    note: item.note ?? "",
  }));

/** Form values for an existing quotation. */
export const valuesFromQuote = (quote: Quotation): QuoteFormInput => ({
  quoteNumber: quote.quote_number ?? "",
  tenantId: quote.tenant_id,
  dealId: quote.deal_id != null ? String(quote.deal_id) : "",
  // The form allows 1 to 365 days of validity.
  validDays:
    quote.valid_until && quote.issue_date
      ? Math.min(
          365,
          Math.max(1, daysBetween(quote.issue_date, quote.valid_until)),
        )
      : 30,
  clientName: quote.client_name ?? "",
  clientCompany:
    quote.client_company && quote.client_company !== quote.client_name
      ? quote.client_company
      : "",
  clientPhone: quote.client_phone ?? "",
  clientEmail: quote.client_email ?? "",
  trnNumber: quote.trn_number ?? "",
  lineItems: (quote.line_items ?? []).map((line, index) => ({
    id: line.id || `item-${quote.id}-${index}`,
    description: line.description ?? "",
    unit: (QUOTE_UNITS as readonly string[]).includes(line.unit)
      ? line.unit
      : "L.S.",
    quantity: String(line.quantity ?? ""),
    unit_price: String(line.unit_price ?? ""),
  })),
  notes: quote.notes ?? "",
  issueDate: quote.issue_date ?? todayInput(),
  projectName: quote.project_name ?? "",
  projectLocation: quote.project_location ?? "",
  projectCategory: quote.project_category ?? "",
  scopeTitle: quote.scope_title ?? "",
  scopeStyle: quote.scope_style === "numbered" ? "numbered" : "bullet",
  scopeItems: toDrafts(quote.scope_items, `scope-${quote.id}`),
  exclusionItems: toDrafts(quote.exclusion_items, `excl-${quote.id}`),
  vatPercent: String(
    Math.round((quote.vat_rate ?? DEFAULT_VAT_PERCENT / 100) * 10000) / 100,
  ),
  milestones: (quote.payment_milestones ?? []).map((m, index) => ({
    id: m.id || `ms-${quote.id}-${index}`,
    type: m.type === "fixed" ? "fixed" : "percentage",
    value: String(m.type === "fixed" ? (m.fixed_amount ?? 0) : m.percentage),
    description: m.description ?? "",
    dueDate: m.due_date ?? "",
  })),
});

const sectionItems = (items: QuoteFormValues["scopeItems"]) =>
  items.map((item) => ({
    id: item.id,
    text: item.text,
    ...(item.note ? { note: item.note } : {}),
  }));

interface BuildContext {
  /** The quotation being edited, if any. */
  original?: Quotation | null;
  companyName: string;
  leadId?: Quotation["deal_id"];
  /** Shown in previews and the demo; the server sets the real one. */
  terms: QuoteTermsSnapshot | null;
}

/**
 * The quotation to save (or preview) from valid form values. Totals and
 * milestone amounts are computed here for the preview; the database
 * recomputes them, assigns the number and freezes the terms.
 */
export const buildQuotation = (
  data: QuoteFormValues,
  { original, companyName, leadId, terms }: BuildContext,
): NewQuotation => {
  const isEditing = Boolean(original);
  const vatRate = data.vatPercent / 100;
  const totals = quoteTotals(data.lineItems, vatRate);
  const issueDate = original?.issue_date ?? data.issueDate;
  const milestoneInputs = data.milestones.map((m) => ({
    type: m.type,
    percentage: m.type === "percentage" ? m.value : 0,
    fixed_amount: m.type === "fixed" ? m.value : 0,
  }));
  const { amounts } = summarizeSchedule(milestoneInputs, totals.total);
  return {
    ...(data.quoteNumber ? { quote_number: data.quoteNumber } : {}),
    tenant_id: original?.tenant_id ?? data.tenantId,
    company_name: original?.company_name ?? companyName,
    trn_number: data.trnNumber,
    client_name: data.clientName,
    client_company: data.clientCompany || data.clientName,
    client_phone: data.clientPhone || undefined,
    client_email: data.clientEmail || undefined,
    // null (not undefined) so clearing the lead on an edit is saved.
    deal_id: leadId ?? (isEditing ? null : undefined),
    issue_date: issueDate,
    valid_until: addDaysInput(data.validDays, localDate(issueDate)),
    currency: "AED",
    status: original?.status ?? "draft",
    line_items: data.lineItems.map((line) => ({
      ...line,
      total: lineTotal(line.quantity, line.unit_price),
    })),
    subtotal: totals.subtotal,
    vat_rate: vatRate,
    vat_amount: totals.vat,
    total_amount: totals.total,
    payment_milestones: data.milestones.map((m, i) => ({
      id: m.id,
      type: m.type,
      percentage: m.type === "percentage" ? m.value : 0,
      ...(m.type === "fixed" ? { fixed_amount: m.value } : {}),
      description: m.description,
      due_date: m.dueDate || null,
      amount: amounts[i],
    })),
    notes: data.notes,
    project_name: data.projectName || (isEditing ? null : undefined),
    project_location: data.projectLocation || null,
    project_category: data.projectCategory || null,
    scope_title: data.scopeTitle || null,
    scope_style: data.scopeStyle,
    scope_items: sectionItems(data.scopeItems),
    exclusion_items: sectionItems(data.exclusionItems),
    // Kept as issued; the server ignores this on save.
    terms_snapshot: original ? (original.terms_snapshot ?? null) : terms,
  };
};
