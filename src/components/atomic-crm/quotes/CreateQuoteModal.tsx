import { useEffect, useMemo, useState } from "react";
import { useDataProvider } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import { useActiveTenant } from "@/hooks/useTenant";
import type { Company, Contact, Deal, Quotation } from "../types";
import {
  errorMessage,
  focusFirstError,
  validateForm,
  type FieldErrors,
} from "../misc/validation/formErrors";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { lastIssuerDetails } from "../invoices/financeApi";
import { quoteSchema, quoteTotals, type QuoteFormInput } from "./quoteSchema";
import {
  buildQuotation,
  emptyQuoteValues,
  valuesFromQuote,
  type NewQuotation,
} from "./quoteFormModel";
import { fetchPublishedTerms } from "./terms/quotationTermsApi";
import { QuoteDetailsStep } from "./QuoteDetailsStep";
import { SectionItemsEditor } from "./SectionItemsEditor";
import { QuotePaymentStep } from "./QuotePaymentStep";
import { QuotePreviewStep } from "./QuotePreviewStep";

export type { NewQuotation } from "./quoteFormModel";

interface CreateQuoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Open leads (enquiries); a quote is sent to a lead, not a project. */
  leads: Deal[];
  /** The quotation being edited; leave out to create a new one. */
  quote?: Quotation | null;
  /**
   * Saves the quotation; rejects with a readable error when it fails. When
   * editing, the status, issue date, company and terms stay as they are.
   */
  onSave: (quote: NewQuotation) => Promise<void>;
}

const FORM_ID = "create-quote";

const STEPS = [
  { id: "details", label: "Client & project" },
  { id: "scope", label: "Scope of works" },
  { id: "exclusions", label: "Exclusions" },
  { id: "payment", label: "Pricing & payment" },
  { id: "preview", label: "Preview" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

/** The step showing a field, for jumping to the first error. */
const stepOf = (field: string): StepId => {
  if (field.startsWith("scope")) return "scope";
  if (field.startsWith("exclusion")) return "exclusions";
  if (/^(lineItems|vatPercent|milestones|notes)/.test(field)) return "payment";
  return "details";
};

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
      : emptyQuoteValues(tenant?.tenant_id ?? companies[0]?.tenant_id ?? 1),
  );
  const [step, setStep] = useState<StepId>("details");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pendingFocus, setPendingFocus] = useState<FieldErrors | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const tenantId = Number(values.tenantId);

  // A new quotation carries its company's published master terms; an edited
  // one keeps the terms it was issued with.
  const { data: publishedTerms = null, isPending: termsLoading } = useQuery({
    queryKey: ["quotation-terms", "published", tenantId],
    queryFn: () => fetchPublishedTerms(tenantId),
    enabled: !isEditing,
  });
  const terms = isEditing ? (quote?.terms_snapshot ?? null) : publishedTerms;

  useEffect(() => {
    // An edited quotation keeps the TRN it was issued with.
    if (isEditing || !isSupabaseBackendAvailable()) return;
    let cancelled = false;
    lastIssuerDetails(tenantId)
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
  }, [tenantId, isEditing]);

  useEffect(() => {
    if (pendingFocus) {
      focusFirstError(FORM_ID, pendingFocus);
      setPendingFocus(null);
    }
  }, [pendingFocus]);

  const clearError = (field: string) => {
    if (!errors[field]) return;
    setErrors((current) => {
      const rest = { ...current };
      delete rest[field];
      return rest;
    });
  };

  const update = <K extends keyof QuoteFormInput>(
    field: K,
    value: QuoteFormInput[K],
  ) => {
    setValues((current) => ({ ...current, [field]: value }));
    clearError(field);
  };

  /** Replaces a list and clears the errors of its entries. */
  const updateList = <
    K extends "scopeItems" | "exclusionItems" | "lineItems" | "milestones",
  >(
    field: K,
    value: QuoteFormInput[K],
  ) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(field)),
      ),
    );
  };

  // Archived leads are left out, except the one this quotation already uses.
  const tenantLeads = leads.filter(
    (lead) =>
      Number(lead.tenant_id) === tenantId &&
      (!lead.archived_at || String(lead.id) === String(quote?.deal_id ?? "")),
  );

  // Choosing a lead fills in its organisation, first contact and name as the
  // project, but never overwrites what the person already typed.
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
      projectName: current.projectName || lead.name || "",
      clientCompany: current.clientCompany || organisation?.name || "",
      clientName: current.clientName || contactName,
      clientEmail:
        current.clientEmail || contact?.email_jsonb?.[0]?.email || "",
      clientPhone:
        current.clientPhone || contact?.phone_jsonb?.[0]?.number || "",
    }));
  };

  const vatRate = Number(values.vatPercent) / 100;
  const totals = quoteTotals(
    values.lineItems,
    Number.isFinite(vatRate) ? vatRate : 0,
  );
  const companyName = (data: { tenantId: number }) => {
    const company = companies.find((c) => c.tenant_id === data.tenantId);
    return company?.legal_name ?? company?.name ?? "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const result = validateForm(quoteSchema, values);
    setErrors(result.errors);
    setSaveError("");
    if (!result.success) {
      const first = Object.keys(result.errors)[0];
      if (first) setStep(stepOf(first));
      setPendingFocus(result.errors);
      return;
    }
    const data = result.data;
    const lead = tenantLeads.find((l) => String(l.id) === data.dealId);
    setSaving(true);
    try {
      await onSave(
        buildQuotation(data, {
          original: quote,
          companyName: companyName(data),
          leadId: lead?.id,
          terms,
        }),
      );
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

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const errorSteps = new Set(Object.keys(errors).map(stepOf));

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center overflow-y-auto bg-background/80 p-2 pad-safe backdrop-blur-sm animate-in fade-in duration-150 sm:p-4"
    >
      {discardPrompt}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${FORM_ID}-title`}
        className="my-2 w-full max-w-5xl space-y-5 rounded-xl border border-border bg-card p-4 shadow-xl animate-in zoom-in-95 duration-150 sm:my-8 sm:p-6"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="space-y-0.5">
            <h2
              id={`${FORM_ID}-title`}
              className="text-base font-semibold tracking-tight text-foreground"
            >
              {quote ? `Edit ${quote.quote_number}` : "New quotation"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {quote
                ? "You can correct the quotation number until it is invoiced. The company and general terms stay the same."
                : "Leave the quotation number blank to number it automatically. General terms are added automatically."}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Quotation steps">
          <ol className="flex gap-1 overflow-x-auto text-xs">
            {STEPS.map((s, i) => (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setStep(s.id)}
                  aria-current={s.id === step ? "step" : undefined}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium transition-colors ${
                    s.id === step
                      ? "border-primary bg-primary text-primary-foreground"
                      : errorSteps.has(s.id)
                        ? "border-destructive/60 text-destructive"
                        : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className="tabular-nums">{i + 1}</span>
                  {s.label}
                  {s.id === "scope" && values.scopeItems.length > 0 && (
                    <span className="opacity-75">
                      ({values.scopeItems.length})
                    </span>
                  )}
                  {s.id === "exclusions" &&
                    values.exclusionItems.length > 0 && (
                      <span className="opacity-75">
                        ({values.exclusionItems.length})
                      </span>
                    )}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <form
          id={FORM_ID}
          noValidate
          onSubmit={handleSubmit}
          className="space-y-5 text-xs"
        >
          {step === "details" && (
            <QuoteDetailsStep
              formId={FORM_ID}
              values={values}
              errors={errors}
              isEditing={isEditing}
              companies={companies}
              leads={tenantLeads}
              update={update}
              onChooseLead={(id) => void chooseLead(id)}
            />
          )}

          {step === "scope" && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto]">
                <div className="space-y-1">
                  <label
                    htmlFor={`${FORM_ID}-scopeTitle`}
                    className="font-semibold text-muted-foreground"
                  >
                    Scope heading (optional)
                  </label>
                  <input
                    id={`${FORM_ID}-scopeTitle`}
                    type="text"
                    maxLength={200}
                    placeholder="e.g. Statutory approvals & permits"
                    value={values.scopeTitle}
                    onChange={(e) => update("scopeTitle", e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <fieldset className="space-y-1">
                  <legend className="font-semibold text-muted-foreground">
                    List style
                  </legend>
                  <div className="flex gap-1">
                    {(["bullet", "numbered"] as const).map((style) => (
                      <label
                        key={style}
                        className={`cursor-pointer rounded-lg border px-3 py-2 ${values.scopeStyle === style ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground"}`}
                      >
                        <input
                          type="radio"
                          name="scopeStyle"
                          className="sr-only"
                          checked={values.scopeStyle === style}
                          onChange={() => update("scopeStyle", style)}
                        />
                        {style === "bullet" ? "Bullets" : "Numbered"}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
              <SectionItemsEditor
                formId={FORM_ID}
                field="scopeItems"
                kind="scope"
                noun="Scope item"
                tenantId={tenantId}
                items={values.scopeItems}
                errors={errors}
                onChange={(items) => updateList("scopeItems", items)}
                emptyHint="No scope yet. Add what this project includes, one item at a time."
              />
            </div>
          )}

          {step === "exclusions" && (
            <SectionItemsEditor
              formId={FORM_ID}
              field="exclusionItems"
              kind="exclusion"
              noun="Exclusion"
              tenantId={tenantId}
              items={values.exclusionItems}
              errors={errors}
              onChange={(items) => updateList("exclusionItems", items)}
              emptyHint="No exclusions. Add what this quotation does not cover, or pick a saved suggestion."
            />
          )}

          {step === "payment" && (
            <QuotePaymentStep
              formId={FORM_ID}
              values={values}
              errors={errors}
              totals={totals}
              terms={terms}
              termsLoading={!isEditing && termsLoading}
              isEditing={isEditing}
              update={update}
              updateList={updateList}
              clearError={clearError}
            />
          )}

          {step === "preview" && (
            <QuotePreviewStep
              values={values}
              original={quote}
              terms={terms}
              companyName={companyName({ tenantId })}
              operatingCompany={
                companies.find((c) => c.tenant_id === tenantId)?.id ?? ""
              }
              leads={tenantLeads}
              onGoTo={(field) => setStep(stepOf(field))}
            />
          )}

          {saveError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
            >
              {saveError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-3">
            <div className="flex gap-2">
              {stepIndex > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setStep(STEPS[stepIndex - 1].id)}
                  className="gap-1"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Back
                </Button>
              )}
              {stepIndex < STEPS.length - 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStep(STEPS[stepIndex + 1].id)}
                  className="gap-1"
                >
                  Next: {STEPS[stepIndex + 1].label}
                  <ChevronRight className="h-4 w-4" />
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
              >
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
          </div>
        </form>
      </div>
    </div>
  );
};
