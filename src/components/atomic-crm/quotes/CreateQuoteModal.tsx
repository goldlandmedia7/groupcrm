import { useEffect, useMemo, useState } from "react";
import { useDataProvider } from "ra-core";
import { X, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import { useActiveTenant } from "@/hooks/useTenant";
import type { Company, Contact, Deal, Quotation } from "../types";
import { FieldError } from "../misc/validation/FieldError";
import {
  errorMessage,
  fieldA11y,
  focusFirstError,
  validateForm,
  type FieldErrors,
} from "../misc/validation/formErrors";
import { addDaysInput, todayInput } from "../misc/validation/fields";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { lastIssuerDetails } from "../invoices/financeApi";
import {
  DEFAULT_MILESTONES,
  MAX_LINE_ITEMS,
  QUOTE_UNITS,
  VALIDITY_OPTIONS,
  lineTotal,
  quoteSchema,
  quoteTotals,
  type QuoteFormInput,
} from "./quoteSchema";

export type NewQuotation = Omit<
  Quotation,
  "id" | "created_at" | "updated_at" | "quote_number" | "operating_company"
>;

interface CreateQuoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Open leads (enquiries); a quote is sent to a lead, not a project. */
  leads: Deal[];
  /** The quotation being edited; leave out to create a new one. */
  quote?: Quotation | null;
  /**
   * Saves the quotation; rejects with a readable error when it fails. When
   * editing, the status, issue date and company are left as they are.
   */
  onSave: (quote: NewQuotation) => Promise<void>;
}

type LineDraft = QuoteFormInput["lineItems"][number];

const FORM_ID = "create-quote";
const VAT_RATE = 0.05;

const formatAED = (value: number) =>
  new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    maximumFractionDigits: 2,
  }).format(value);

const fieldClass = (errors: FieldErrors, field: string, extra = "") =>
  `w-full px-3 py-2 rounded-lg bg-background border text-foreground focus:outline-none focus:ring-1 focus:ring-primary ${errors[field] ? "border-destructive" : "border-border"} ${extra}`;

let lineCounter = 0;
const newLine = (): LineDraft => ({
  id: `item-${Date.now()}-${lineCounter++}`,
  description: "",
  unit: "L.S.",
  quantity: "1",
  unit_price: "",
});

const DEFAULT_TERMS =
  "Authority fees (DM / DCD / DEWA) are billed at actual cost. Prices in AED.";

/** A yyyy-mm-dd date as local midnight, so adding days never shifts a day. */
const localDate = (value: string) => new Date(`${value}T00:00:00`);

const daysBetween = (from: string, to: string) =>
  Math.round(
    (localDate(to).getTime() - localDate(from).getTime()) / 86_400_000,
  );

/** Form values for an existing quotation. */
const valuesFromQuote = (quote: Quotation): QuoteFormInput => ({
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
});

export const CreateQuoteModal = (props: CreateQuoteModalProps) =>
  props.isOpen ? <QuoteForm {...props} /> : null;

const QuoteForm = ({
  onClose,
  leads,
  quote,
  onSave,
}: CreateQuoteModalProps) => {
  const isEditing = Boolean(quote);
  const dataProvider = useDataProvider();
  const { handleBackdropClick, requestClose, discardPrompt } =
    useModalShortcuts({ isOpen: true, onClose, guardUnsavedChanges: true });
  const { tenant, tenants } = useActiveTenant();
  const companies = useMemo(
    () => tenants.filter((t) => t.tenant_id != null),
    [tenants],
  );

  const [values, setValues] = useState<QuoteFormInput>(() =>
    quote
      ? valuesFromQuote(quote)
      : {
          tenantId: tenant?.tenant_id ?? companies[0]?.tenant_id ?? 1,
          dealId: "",
          validDays: 30,
          clientName: "",
          clientCompany: "",
          clientPhone: "",
          clientEmail: "",
          trnNumber: "",
          lineItems: [newLine()],
          notes: DEFAULT_TERMS,
        },
  );
  // An edited quotation keeps its own payment schedule.
  const milestones = quote?.payment_milestones?.length
    ? quote.payment_milestones
    : DEFAULT_MILESTONES;
  const validityOptions = [
    ...new Set([...VALIDITY_OPTIONS, Number(values.validDays)]),
  ].sort((a, b) => a - b);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    // An edited quotation keeps the TRN it was issued with.
    if (isEditing || !isSupabaseBackendAvailable()) return;
    let cancelled = false;
    lastIssuerDetails(Number(values.tenantId))
      .then((details) => {
        if (!cancelled)
          setValues((current) => ({
            ...current,
            trnNumber: details.trn_number,
          }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [values.tenantId, isEditing]);

  const clearError = (field: string) => {
    if (!errors[field]) return;
    setErrors((current) => {
      const rest = { ...current };
      delete rest[field];
      return rest;
    });
  };

  const update = (field: keyof QuoteFormInput, value: unknown) => {
    setValues((current) => ({ ...current, [field]: value }));
    clearError(field);
  };

  const bind = (field: keyof QuoteFormInput) => ({
    value: String(values[field] ?? ""),
    onChange: (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => update(field, event.target.value),
    ...fieldA11y(FORM_ID, field, errors),
  });

  const updateLine = (index: number, field: keyof LineDraft, value: string) => {
    setValues((current) => ({
      ...current,
      lineItems: current.lineItems.map((line, i) =>
        i === index ? { ...line, [field]: value } : line,
      ),
    }));
    clearError(`lineItems.${index}.${field}`);
    clearError("lineItems");
  };

  const addLine = () =>
    setValues((current) => ({
      ...current,
      lineItems: [...current.lineItems, newLine()],
    }));

  const removeLine = (index: number) =>
    setValues((current) => ({
      ...current,
      lineItems: current.lineItems.filter((_, i) => i !== index),
    }));

  // Archived leads are left out, except the one this quotation already uses.
  const tenantLeads = leads.filter(
    (lead) =>
      Number(lead.tenant_id) === Number(values.tenantId) &&
      (!lead.archived_at || String(lead.id) === String(quote?.deal_id ?? "")),
  );

  // Choosing a lead fills in its organisation and first contact, but never
  // overwrites what the person already typed.
  const chooseLead = async (dealId: string) => {
    update("dealId", dealId);
    const lead = tenantLeads.find((l) => String(l.id) === dealId);
    if (!lead) return;
    const [organisation, contact] = await Promise.all([
      lead.company_id != null
        ? dataProvider
            .getOne<Company>("companies", { id: lead.company_id })
            .then((r) => r.data)
            .catch(() => undefined)
        : undefined,
      lead.contact_ids?.length
        ? dataProvider
            .getOne<Contact>("contacts", { id: lead.contact_ids[0] })
            .then((r) => r.data)
            .catch(() => undefined)
        : undefined,
    ]);
    const contactName = contact
      ? `${contact.first_name ?? ""} ${contact.last_name ?? ""}`.trim()
      : "";
    setValues((current) => ({
      ...current,
      clientCompany: current.clientCompany || organisation?.name || "",
      clientName: current.clientName || contactName,
      clientEmail:
        current.clientEmail || contact?.email_jsonb?.[0]?.email || "",
      clientPhone:
        current.clientPhone || contact?.phone_jsonb?.[0]?.number || "",
    }));
  };
  const totals = quoteTotals(values.lineItems, quote?.vat_rate ?? VAT_RATE);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const result = validateForm(quoteSchema, values);
    setErrors(result.errors);
    setSaveError("");
    if (!result.success) {
      focusFirstError(FORM_ID, result.errors);
      return;
    }
    const data = result.data;
    const lead = tenantLeads.find((l) => String(l.id) === data.dealId);
    const lineItems = data.lineItems.map((line) => ({
      ...line,
      total: lineTotal(line.quantity, line.unit_price),
    }));
    const company = companies.find((c) => c.tenant_id === data.tenantId);
    const issueDate = quote?.issue_date ?? todayInput();
    setSaving(true);
    try {
      await onSave({
        tenant_id: quote?.tenant_id ?? data.tenantId,
        company_name: quote?.company_name ?? company?.legal_name ?? "",
        trn_number: data.trnNumber,
        client_name: data.clientName,
        client_company: data.clientCompany || data.clientName,
        client_phone: data.clientPhone || undefined,
        client_email: data.clientEmail || undefined,
        // null (not undefined) so clearing the lead on an edit is saved.
        deal_id: lead?.id ?? (isEditing ? null : undefined),
        issue_date: issueDate,
        valid_until: addDaysInput(data.validDays, localDate(issueDate)),
        currency: "AED",
        status: quote?.status ?? "draft",
        line_items: lineItems,
        subtotal: totals.subtotal,
        vat_rate: quote?.vat_rate ?? VAT_RATE,
        vat_amount: totals.vat,
        total_amount: totals.total,
        payment_milestones: milestones.map((m) => ({
          ...m,
          amount: Math.round(totals.total * m.percentage) / 100,
        })),
        notes: data.notes,
      });
      onClose();
    } catch (cause) {
      setSaveError(
        errorMessage(
          cause,
          isEditing
            ? "Could not save the quotation."
            : "Could not create the quotation.",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center bg-background/80 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-150"
    >
      {discardPrompt}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${FORM_ID}-title`}
        className="w-full max-w-4xl bg-card rounded-xl border border-border shadow-xl p-4 sm:p-6 space-y-6 my-2 sm:my-8 animate-in zoom-in-95 duration-150"
      >
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="space-y-0.5">
            <h2
              id={`${FORM_ID}-title`}
              className="text-base font-semibold tracking-tight text-foreground"
            >
              {quote ? `Edit ${quote.quote_number}` : "New quotation"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {quote
                ? "Totals include VAT. The quotation number and company stay the same."
                : "Totals include 5% VAT. The quotation number is assigned when you save."}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          id={FORM_ID}
          noValidate
          onSubmit={handleSubmit}
          className="space-y-5 text-xs"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 rounded-xl bg-muted/20 border border-border/60">
            <div className="space-y-1">
              <label
                htmlFor={`${FORM_ID}-tenantId`}
                className="font-semibold text-muted-foreground"
              >
                {" "}
                Issuing company *
              </label>
              <select
                {...bind("tenantId")}
                disabled={isEditing}
                onChange={(e) => {
                  update("tenantId", Number(e.target.value));
                  update("dealId", "");
                }}
                className={fieldClass(errors, "tenantId", "font-semibold")}
              >
                {companies.map((company) => (
                  <option key={company.id} value={company.tenant_id ?? ""}>
                    {company.legal_name || company.name}
                  </option>
                ))}
              </select>
              <FieldError formId={FORM_ID} field="tenantId" errors={errors} />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${FORM_ID}-trnNumber`}
                className="font-semibold text-muted-foreground"
              >
                Company TRN
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={20}
                placeholder="15 digits"
                {...bind("trnNumber")}
                className={fieldClass(errors, "trnNumber", "tabular-nums")}
              />
              <FieldError formId={FORM_ID} field="trnNumber" errors={errors} />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${FORM_ID}-dealId`}
                className="font-semibold text-muted-foreground"
              >
                {" "}
                Lead / enquiry
              </label>
              <select
                {...bind("dealId")}
                onChange={(e) => void chooseLead(e.target.value)}
                className={fieldClass(errors, "dealId")}
              >
                <option value="">No lead</option>
                {tenantLeads.map((lead) => (
                  <option key={lead.id} value={String(lead.id)}>
                    {lead.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${FORM_ID}-validDays`}
                className="font-semibold text-muted-foreground"
              >
                {" "}
                Valid for
              </label>
              <select
                {...bind("validDays")}
                className={fieldClass(errors, "validDays")}
              >
                {validityOptions.map((days) => (
                  <option key={days} value={days}>
                    {days} days
                  </option>
                ))}
              </select>
              <FieldError formId={FORM_ID} field="validDays" errors={errors} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label
                htmlFor={`${FORM_ID}-clientName`}
                className="font-semibold text-muted-foreground"
              >
                {" "}
                Client contact name *
              </label>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Eng. Tariq Al-Falasi"
                {...bind("clientName")}
                className={fieldClass(errors, "clientName")}
              />
              <FieldError formId={FORM_ID} field="clientName" errors={errors} />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${FORM_ID}-clientCompany`}
                className="font-semibold text-muted-foreground"
              >
                Client organisation
              </label>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Al Falasi Properties LLC"
                {...bind("clientCompany")}
                className={fieldClass(errors, "clientCompany")}
              />
              <FieldError
                formId={FORM_ID}
                field="clientCompany"
                errors={errors}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${FORM_ID}-clientPhone`}
                className="font-semibold text-muted-foreground"
              >
                WhatsApp / phone
              </label>
              <input
                type="tel"
                inputMode="tel"
                placeholder="+971 50 123 4567"
                {...bind("clientPhone")}
                className={fieldClass(errors, "clientPhone", "tabular-nums")}
              />
              <FieldError
                formId={FORM_ID}
                field="clientPhone"
                errors={errors}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${FORM_ID}-clientEmail`}
                className="font-semibold text-muted-foreground"
              >
                Client email
              </label>
              <input
                type="email"
                placeholder="client@company.ae"
                {...bind("clientEmail")}
                className={fieldClass(errors, "clientEmail")}
              />
              <FieldError
                formId={FORM_ID}
                field="clientEmail"
                errors={errors}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-foreground text-sm">
                Line items
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addLine}
                disabled={values.lineItems.length >= MAX_LINE_ITEMS}
                className="h-7 text-xs flex items-center gap-1 text-primary"
              >
                <Plus className="w-3.5 h-3.5" />
                Add item
              </Button>
            </div>
            <FieldError formId={FORM_ID} field="lineItems" errors={errors} />

            <div className="border border-border rounded-xl overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">#</th>
                    <th className="py-2.5 px-3 font-semibold w-1/2">
                      Description
                    </th>
                    <th className="py-2.5 px-2 font-semibold w-24">Unit</th>
                    <th className="py-2.5 px-2 font-semibold w-20">Qty</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      Rate (AED)
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      Total (AED)
                    </th>
                    <th className="py-2.5 px-2 text-center w-10">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {values.lineItems.map((item, idx) => (
                    <tr key={item.id} className="align-top hover:bg-muted/20">
                      <td className="py-2 px-3 tabular-nums text-muted-foreground">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          maxLength={500}
                          aria-label={`Item ${idx + 1} description`}
                          placeholder="Scope of works"
                          value={item.description}
                          onChange={(e) =>
                            updateLine(idx, "description", e.target.value)
                          }
                          {...fieldA11y(
                            FORM_ID,
                            `lineItems.${idx}.description`,
                            errors,
                          )}
                          className={fieldClass(
                            errors,
                            `lineItems.${idx}.description`,
                            "px-2 py-1",
                          )}
                        />
                        <FieldError
                          formId={FORM_ID}
                          field={`lineItems.${idx}.description`}
                          errors={errors}
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          aria-label={`Item ${idx + 1} unit`}
                          value={item.unit}
                          onChange={(e) =>
                            updateLine(idx, "unit", e.target.value)
                          }
                          className="w-full min-w-20 px-1.5 py-1 rounded bg-background border border-border text-foreground"
                        >
                          {QUOTE_UNITS.map((unit) => (
                            <option key={unit} value={unit}>
                              {unit}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0.01}
                          step="any"
                          aria-label={`Item ${idx + 1} quantity`}
                          value={String(item.quantity)}
                          onChange={(e) =>
                            updateLine(idx, "quantity", e.target.value)
                          }
                          {...fieldA11y(
                            FORM_ID,
                            `lineItems.${idx}.quantity`,
                            errors,
                          )}
                          className={fieldClass(
                            errors,
                            `lineItems.${idx}.quantity`,
                            "px-2 py-1 tabular-nums",
                          )}
                        />
                        <FieldError
                          formId={FORM_ID}
                          field={`lineItems.${idx}.quantity`}
                          errors={errors}
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          aria-label={`Item ${idx + 1} rate`}
                          value={String(item.unit_price)}
                          onChange={(e) =>
                            updateLine(idx, "unit_price", e.target.value)
                          }
                          {...fieldA11y(
                            FORM_ID,
                            `lineItems.${idx}.unit_price`,
                            errors,
                          )}
                          className={fieldClass(
                            errors,
                            `lineItems.${idx}.unit_price`,
                            "px-2 py-1 tabular-nums text-right",
                          )}
                        />
                        <FieldError
                          formId={FORM_ID}
                          field={`lineItems.${idx}.unit_price`}
                          errors={errors}
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-medium text-foreground tabular-nums">
                        {formatAED(lineTotal(item.quantity, item.unit_price))}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          disabled={values.lineItems.length <= 1}
                          aria-label={`Remove item ${idx + 1}`}
                          className="p-1 rounded text-muted-foreground hover:text-red-400 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-muted/20 border border-border/60 space-y-2">
              <span className="font-bold text-foreground block">
                Payment schedule
              </span>
              <div className="space-y-1.5">
                {milestones.map((ms) => (
                  <div
                    key={ms.id}
                    className="flex items-center justify-between text-[11px] text-muted-foreground py-0.5 border-b border-border/40 last:border-0"
                  >
                    <span className="truncate pr-2">
                      <strong>{ms.percentage}%</strong> {ms.description}
                    </span>
                    <strong className="text-foreground shrink-0 tabular-nums">
                      {formatAED(
                        Math.round(totals.total * ms.percentage) / 100,
                      )}
                    </strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-muted/30 border border-border space-y-2 text-right">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Subtotal</span>
                <span className="font-medium text-foreground tabular-nums">
                  {formatAED(totals.subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>
                  VAT ({Math.round((quote?.vat_rate ?? VAT_RATE) * 10000) / 100}
                  %)
                </span>
                <span className="font-medium text-foreground tabular-nums">
                  {formatAED(totals.vat)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-foreground pt-2 border-t border-border">
                <span>Total (AED)</span>
                <span className="tabular-nums">{formatAED(totals.total)}</span>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor={`${FORM_ID}-notes`}
              className="font-semibold text-muted-foreground"
            >
              Terms and conditions
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              {...bind("notes")}
              className={fieldClass(errors, "notes")}
            />
            <FieldError formId={FORM_ID} field="notes" errors={errors} />
          </div>

          {saveError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
            >
              {saveError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving
                ? "Saving…"
                : isEditing
                  ? "Save changes"
                  : "Create quotation"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
