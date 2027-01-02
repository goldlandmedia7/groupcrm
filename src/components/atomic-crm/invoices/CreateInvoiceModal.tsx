import { useEffect, useMemo, useState } from "react";
import { X, Receipt, Calculator, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGetList, useNotify } from "ra-core";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import { useActiveTenant } from "@/hooks/useTenant";
import type { Invoice, Project, Quotation } from "../types";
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
import { lastIssuerDetails } from "./financeApi";
import {
  invoiceSchema,
  invoiceTotals,
  type InvoiceFormInput,
} from "./invoiceSchemas";

export type NewInvoice = Omit<
  Invoice,
  | "id"
  | "invoice_number"
  | "operating_company"
  | "company_name"
  | "status"
  | "amount_paid"
  | "proforma_number"
  | "tax_invoice_date"
>;

interface CreateInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The invoice being edited; leave out to create a new one. */
  invoice?: Invoice | null;
  /** Saves the invoice; rejects with a readable error when the save fails. */
  onSave: (newInvoice: NewInvoice) => Promise<void>;
  /** For a new invoice: which kind is pre-selected. */
  documentType?: InvoiceDocumentType;
}

type InvoiceDocumentType = "proforma" | "tax";

const DOCUMENT_TYPES: {
  id: InvoiceDocumentType;
  label: string;
  hint: string;
}[] = [
  {
    id: "proforma",
    label: "Proforma invoice",
    hint: "Asks for payment. Becomes the tax invoice once paid in full.",
  },
  {
    id: "tax",
    label: "Tax invoice",
    hint: "Issued now with its tax invoice number, dated the issue date.",
  },
];

const FORM_ID = "create-invoice";

const formatAED = (value: number) =>
  new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    maximumFractionDigits: 2,
  }).format(value);

const inputClass = (errors: FieldErrors, field: string, extra = "") =>
  `w-full bg-muted/40 border rounded-xl px-3 py-2.5 text-foreground ${errors[field] ? "border-destructive" : "border-border"} ${extra}`;

/** Percent shown in the form for a stored rate (0.05 -> "5"). */
const percent = (rate: number | null | undefined) =>
  String(Math.round((rate ?? 0) * 10000) / 100);

const valuesFromInvoice = (invoice: Invoice): InvoiceFormInput => ({
  tenantId: invoice.tenant_id,
  projectId: invoice.project_id != null ? String(invoice.project_id) : "",
  quotationRef: invoice.quotation_ref ?? "",
  clientName: invoice.client_name ?? "",
  clientCompany:
    invoice.client_company && invoice.client_company !== invoice.client_name
      ? invoice.client_company
      : "",
  clientTrn: invoice.client_trn ?? "",
  clientPhone: invoice.client_phone ?? "",
  clientEmail: invoice.client_email ?? "",
  grossAmount: String(invoice.gross_amount ?? ""),
  vatPercent: percent(invoice.vat_rate),
  retentionPercent: percent(invoice.retention_rate),
  issueDate: invoice.issue_date ?? todayInput(),
  dueDate: invoice.due_date ?? "",
  trnNumber: invoice.trn_number ?? "",
  bankName: invoice.bank_name ?? "",
  bankIban: invoice.bank_iban ?? "",
  notes: invoice.notes ?? "",
});

export const CreateInvoiceModal = (props: CreateInvoiceModalProps) =>
  props.isOpen ? <InvoiceForm {...props} /> : null;

const InvoiceForm = ({
  onClose,
  invoice,
  onSave,
  documentType: initialType = "proforma",
}: CreateInvoiceModalProps) => {
  const [documentType, setDocumentType] =
    useState<InvoiceDocumentType>(initialType);
  const isEditing = Boolean(invoice);
  const typeLabel = documentType === "tax" ? "Tax invoice" : "Proforma invoice";
  // Amounts are frozen on the server once money has been received.
  const amountsLocked = (invoice?.amount_paid ?? 0) > 0;
  const notify = useNotify();
  const { handleBackdropClick, requestClose, discardPrompt } =
    useModalShortcuts({ isOpen: true, onClose, guardUnsavedChanges: true });
  const { tenant, tenants } = useActiveTenant();
  const companies = useMemo(
    () => tenants.filter((t) => t.tenant_id != null),
    [tenants],
  );

  const [values, setValues] = useState<InvoiceFormInput>(() =>
    invoice
      ? valuesFromInvoice(invoice)
      : {
          tenantId: tenant?.tenant_id ?? companies[0]?.tenant_id ?? 1,
          projectId: "",
          quotationRef: "",
          clientName: "",
          clientCompany: "",
          clientTrn: "",
          clientPhone: "",
          clientEmail: "",
          grossAmount: "",
          vatPercent: "5",
          retentionPercent: "0",
          issueDate: todayInput(),
          dueDate: addDaysInput(30),
          trnNumber: "",
          bankName: "",
          bankIban: "",
          notes: "",
        },
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const { data: projects } = useGetList<Project>("projects", {
    pagination: { page: 1, perPage: 100 },
    filter: { tenant_id: values.tenantId },
  });
  const { data: quotes } = useGetList<Quotation>("quotations", {
    pagination: { page: 1, perPage: 100 },
    filter: { tenant_id: values.tenantId },
  });

  // Prefill the company's TRN and bank from its last invoice (new ones only).
  useEffect(() => {
    if (isEditing || !isSupabaseBackendAvailable()) return;
    let cancelled = false;
    lastIssuerDetails(Number(values.tenantId))
      .then((details) => {
        if (cancelled) return;
        setValues((current) => ({
          ...current,
          trnNumber: details.trn_number,
          bankName: details.bank_name,
          bankIban: details.bank_iban,
        }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [values.tenantId, isEditing]);

  const update = (field: keyof InvoiceFormInput, value: string | number) => {
    setValues((current) => ({ ...current, [field]: value }));
    if (errors[field]) {
      setErrors((current) => {
        const rest = { ...current };
        delete rest[field];
        return rest;
      });
    }
  };

  const bind = (field: keyof InvoiceFormInput) => ({
    value: String(values[field] ?? ""),
    onChange: (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => update(field, event.target.value),
    ...fieldA11y(FORM_ID, field, errors),
  });

  const totals = invoiceTotals(
    Number(values.grossAmount),
    Number(values.vatPercent),
    Number(values.retentionPercent),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const result = validateForm(invoiceSchema(), values);
    setErrors(result.errors);
    setSaveError("");
    if (!result.success) {
      focusFirstError(FORM_ID, result.errors);
      return;
    }
    const data = result.data;
    const project = projects?.find((p) => String(p.id) === data.projectId);
    setSaving(true);
    try {
      await onSave({
        tenant_id: data.tenantId,
        trn_number: data.trnNumber,
        // null (not undefined) so clearing a link on an edit is saved.
        quotation_ref: data.quotationRef || (isEditing ? null : undefined),
        project_id: project
          ? Number(project.id)
          : isEditing && !data.projectId
            ? null
            : undefined,
        project_name:
          project?.name ?? (isEditing && !data.projectId ? null : undefined),
        client_name: data.clientName,
        client_company: data.clientCompany || data.clientName,
        client_trn: data.clientTrn || null,
        client_phone: data.clientPhone || undefined,
        client_email: data.clientEmail || undefined,
        issue_date: data.issueDate,
        due_date: data.dueDate,
        currency: "AED",
        gross_amount: data.grossAmount,
        vat_rate: data.vatPercent / 100,
        vat_amount: totals.vat,
        retention_rate: data.retentionPercent / 100,
        retention_amount: totals.retention,
        net_payable: totals.net,
        balance_due: totals.net,
        bank_name: data.bankName || undefined,
        bank_iban: data.bankIban || undefined,
        notes: data.notes || undefined,
        // The type is chosen once, when the invoice is created.
        ...(isEditing ? {} : { document_type: documentType }),
      });
      if (!isEditing) {
        notify(`${typeLabel} created for ${formatAED(totals.net)}`, {
          type: "success",
        });
      }
      onClose();
    } catch (cause) {
      setSaveError(
        errorMessage(
          cause,
          isEditing
            ? "Could not save the invoice."
            : "Could not create the invoice.",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center p-2 pad-safe sm:p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto"
    >
      {discardPrompt}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${FORM_ID}-title`}
        className="relative w-full max-w-2xl bg-card text-card-foreground border border-border rounded-2xl shadow-2xl overflow-hidden my-2 sm:my-8 animate-in zoom-in-95 duration-150"
      >
        <div className="flex items-center justify-between p-5 border-b border-border/80 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h3
                id={`${FORM_ID}-title`}
                className="text-base font-bold text-foreground"
              >
                {invoice
                  ? `Edit ${invoice.invoice_number}`
                  : `Create ${typeLabel.toLowerCase()}`}
              </h3>
              <p className="text-xs text-muted-foreground">
                {invoice
                  ? "The invoice number, type and company stay the same."
                  : "The number is assigned when you save."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          id={FORM_ID}
          noValidate
          onSubmit={handleSubmit}
          className="p-6 space-y-4"
        >
          {!isEditing && (
            <fieldset className="space-y-1.5 text-xs">
              <legend className="mb-1.5 font-medium text-muted-foreground">
                Invoice type
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DOCUMENT_TYPES.map((type) => (
                  <label
                    key={type.id}
                    className={`flex cursor-pointer gap-2.5 rounded-xl border p-3 transition-colors ${
                      documentType === type.id
                        ? "border-primary bg-primary/5"
                        : "border-border bg-muted/20 hover:bg-muted/40"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${FORM_ID}-documentType`}
                      value={type.id}
                      checked={documentType === type.id}
                      onChange={() => setDocumentType(type.id)}
                      className="mt-0.5 accent-primary"
                    />
                    <span>
                      <span className="block font-semibold text-foreground">
                        {type.label}
                      </span>
                      <span className="block text-muted-foreground">
                        {type.hint}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-tenantId`}
                className="text-foreground font-semibold flex items-center gap-1"
              >
                <Building2 className="w-3.5 h-3.5 text-primary" /> Issuing
                company *
              </label>
              <select
                {...bind("tenantId")}
                disabled={isEditing}
                onChange={(e) => {
                  update("tenantId", Number(e.target.value));
                  update("projectId", "");
                  update("quotationRef", "");
                }}
                className={inputClass(errors, "tenantId")}
              >
                {companies.map((company) => (
                  <option key={company.id} value={company.tenant_id ?? ""}>
                    {company.legal_name || company.name}
                  </option>
                ))}
              </select>
              <FieldError formId={FORM_ID} field="tenantId" errors={errors} />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-projectId`}
                className="text-muted-foreground font-medium"
              >
                Project
              </label>
              <select
                {...bind("projectId")}
                className={inputClass(errors, "projectId")}
              >
                <option value="">No project</option>
                {projects?.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                    {p.reference_no ? ` (${p.reference_no})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-quotationRef`}
                className="text-muted-foreground font-medium"
              >
                Quotation
              </label>
              <select
                {...bind("quotationRef")}
                className={inputClass(errors, "quotationRef")}
              >
                <option value="">None</option>
                {/* Keep the saved reference even if that quote is not listed. */}
                {values.quotationRef &&
                  !quotes?.some(
                    (q) => q.quote_number === values.quotationRef,
                  ) && (
                    <option value={String(values.quotationRef)}>
                      {values.quotationRef}
                    </option>
                  )}
                {quotes?.map((q) => (
                  <option key={q.id} value={q.quote_number}>
                    {q.quote_number} • {q.client_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-issueDate`}
                className="text-foreground font-semibold"
              >
                Issue date *
              </label>
              <input
                type="date"
                max={todayInput()}
                disabled={amountsLocked}
                {...bind("issueDate")}
                className={inputClass(errors, "issueDate")}
              />
              <FieldError formId={FORM_ID} field="issueDate" errors={errors} />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-dueDate`}
                className="text-foreground font-semibold"
              >
                Due date *
              </label>
              <input
                type="date"
                min={String(values.issueDate)}
                {...bind("dueDate")}
                className={inputClass(errors, "dueDate")}
              />
              <FieldError formId={FORM_ID} field="dueDate" errors={errors} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-clientName`}
                className="text-foreground font-semibold"
              >
                Client contact name *
              </label>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Eng. Tariq Al-Falasi"
                {...bind("clientName")}
                className={inputClass(errors, "clientName")}
              />
              <FieldError formId={FORM_ID} field="clientName" errors={errors} />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-clientCompany`}
                className="text-muted-foreground font-medium"
              >
                Client company
              </label>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Al Falasi Properties LLC"
                {...bind("clientCompany")}
                className={inputClass(errors, "clientCompany")}
              />
              <FieldError
                formId={FORM_ID}
                field="clientCompany"
                errors={errors}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor={`${FORM_ID}-clientTrn`}
                className="text-muted-foreground font-medium"
              >
                Client TRN
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={20}
                placeholder="15 digits, if the client is VAT registered"
                {...bind("clientTrn")}
                className={inputClass(errors, "clientTrn", "font-mono")}
              />
              <FieldError formId={FORM_ID} field="clientTrn" errors={errors} />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-clientPhone`}
                className="text-muted-foreground font-medium"
              >
                WhatsApp / phone
              </label>
              <input
                type="tel"
                inputMode="tel"
                placeholder="+971 50 123 4567"
                {...bind("clientPhone")}
                className={inputClass(errors, "clientPhone")}
              />
              <FieldError
                formId={FORM_ID}
                field="clientPhone"
                errors={errors}
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-clientEmail`}
                className="text-muted-foreground font-medium"
              >
                Client email
              </label>
              <input
                type="email"
                placeholder="client@domain.ae"
                {...bind("clientEmail")}
                className={inputClass(errors, "clientEmail")}
              />
              <FieldError
                formId={FORM_ID}
                field="clientEmail"
                errors={errors}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1.5 sm:col-span-1">
              <label
                htmlFor={`${FORM_ID}-grossAmount`}
                className="text-foreground font-bold"
              >
                Amount before VAT (AED) *
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0.01}
                step="0.01"
                disabled={amountsLocked}
                {...bind("grossAmount")}
                className={inputClass(errors, "grossAmount", "font-bold")}
              />
              <FieldError
                formId={FORM_ID}
                field="grossAmount"
                errors={errors}
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-vatPercent`}
                className="text-muted-foreground font-medium"
              >
                VAT %
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.01"
                disabled={amountsLocked}
                {...bind("vatPercent")}
                className={inputClass(errors, "vatPercent")}
              />
              <FieldError formId={FORM_ID} field="vatPercent" errors={errors} />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-retentionPercent`}
                className="text-muted-foreground font-medium"
              >
                Retention %
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={50}
                step="0.01"
                disabled={amountsLocked}
                {...bind("retentionPercent")}
                className={inputClass(errors, "retentionPercent")}
              />
              <FieldError
                formId={FORM_ID}
                field="retentionPercent"
                errors={errors}
              />
            </div>
          </div>

          {amountsLocked && (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs">
              Payments have been received on this invoice, so its amounts and
              issue date are locked. Client details, due date, bank and notes
              can still change.
            </p>
          )}

          <div className="p-4 bg-muted/30 border border-border/60 rounded-xl space-y-2 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Amount before VAT</span>
              <span className="tabular-nums">
                {formatAED(Number(values.grossAmount) || 0)}
              </span>
            </div>
            <div className="flex justify-between text-amber-600">
              <span>VAT ({Number(values.vatPercent) || 0}%)</span>
              <span className="tabular-nums">+{formatAED(totals.vat)}</span>
            </div>
            <div className="flex justify-between text-blue-500">
              <span>Retention ({Number(values.retentionPercent) || 0}%)</span>
              <span className="tabular-nums">
                -{formatAED(totals.retention)}
              </span>
            </div>
            <div className="border-t border-border/80 pt-2 flex justify-between text-base font-bold text-foreground">
              <span>Net payable</span>
              <span className="tabular-nums text-primary">
                {formatAED(totals.net)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-trnNumber`}
                className="text-foreground font-semibold"
              >
                Company TRN *
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={20}
                placeholder="15 digits"
                {...bind("trnNumber")}
                className={inputClass(errors, "trnNumber", "font-mono")}
              />
              <FieldError formId={FORM_ID} field="trnNumber" errors={errors} />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-bankName`}
                className="text-muted-foreground font-medium"
              >
                Bank name
              </label>
              <input
                type="text"
                maxLength={120}
                {...bind("bankName")}
                className={inputClass(errors, "bankName")}
              />
              <FieldError formId={FORM_ID} field="bankName" errors={errors} />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-bankIban`}
                className="text-muted-foreground font-medium"
              >
                IBAN
              </label>
              <input
                type="text"
                maxLength={34}
                placeholder="AE00 0000 0000 0000 0000 000"
                {...bind("bankIban")}
                className={inputClass(errors, "bankIban", "font-mono")}
              />
              <FieldError formId={FORM_ID} field="bankIban" errors={errors} />
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <label
              htmlFor={`${FORM_ID}-notes`}
              className="text-muted-foreground font-medium"
            >
              Terms and notes
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              {...bind("notes")}
              className={inputClass(errors, "notes")}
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

          <div className="pt-3 border-t border-border flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="bg-primary text-primary-foreground text-xs font-semibold gap-1.5"
            >
              <Calculator className="w-4 h-4" />
              {saving
                ? isEditing
                  ? "Saving…"
                  : "Creating…"
                : isEditing
                  ? "Save changes"
                  : "Create invoice"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
