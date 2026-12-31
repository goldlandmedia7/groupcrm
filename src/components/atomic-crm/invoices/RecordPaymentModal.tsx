import { useState } from "react";
import { X, DollarSign, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNotify } from "ra-core";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import type { Invoice } from "../types";
import { FieldError } from "../misc/validation/FieldError";
import {
  errorMessage,
  fieldA11y,
  focusFirstError,
  validateForm,
  type FieldErrors,
} from "../misc/validation/formErrors";
import { todayInput } from "../misc/validation/fields";
import { recordInvoicePayment } from "./financeApi";
import { isProforma } from "./invoiceType";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  paymentSchema,
  type PaymentMethod,
} from "./invoiceSchemas";

interface RecordPaymentModalProps {
  invoice: Invoice | null;
  isOpen: boolean;
  onClose: () => void;
  onPaymentRecorded: (updatedInvoice: Invoice) => void;
}

const FORM_ID = "record-payment";

const formatAED = (value: number) =>
  new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    maximumFractionDigits: 2,
  }).format(value);

export const RecordPaymentModal = ({
  invoice,
  isOpen,
  onClose,
  onPaymentRecorded,
}: RecordPaymentModalProps) => {
  if (!isOpen || !invoice) return null;
  // Keyed so each opening starts from a clean form for that invoice.
  return (
    <PaymentForm
      key={invoice.id}
      invoice={invoice}
      onClose={onClose}
      onPaymentRecorded={onPaymentRecorded}
    />
  );
};

const PaymentForm = ({
  invoice,
  onClose,
  onPaymentRecorded,
}: {
  invoice: Invoice;
  onClose: () => void;
  onPaymentRecorded: (updatedInvoice: Invoice) => void;
}) => {
  const notify = useNotify();
  const { handleBackdropClick, requestClose, discardPrompt } =
    useModalShortcuts({ isOpen: true, onClose, guardUnsavedChanges: true });

  const [values, setValues] = useState({
    amount: String(invoice.balance_due),
    method: "bank_transfer" as PaymentMethod,
    reference: "",
    bankName: "",
    paidOn: todayInput(),
    notes: "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const set =
    (field: keyof typeof values) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const next = event.target.value;
      setValues((current) => ({ ...current, [field]: next }));
      if (errors[field]) {
        setErrors((current) => {
          const rest = { ...current };
          delete rest[field];
          return rest;
        });
      }
    };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const result = validateForm(paymentSchema(invoice.balance_due), values);
    setErrors(result.errors);
    setSaveError("");
    if (!result.success) {
      focusFirstError(FORM_ID, result.errors);
      return;
    }
    setSaving(true);
    try {
      const updated = await recordInvoicePayment(invoice.id, result.data);
      onPaymentRecorded(updated);
      const recorded = `Recorded ${formatAED(result.data.amount)} for ${invoice.invoice_number}`;
      notify(
        isProforma(invoice) && !isProforma(updated)
          ? `${recorded}. Tax invoice ${updated.invoice_number} is ready.`
          : recorded,
        { type: "success" },
      );
      onClose();
    } catch (cause) {
      setSaveError(errorMessage(cause, "Could not record the payment."));
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (field: string) =>
    `w-full bg-muted/40 border rounded-lg px-2.5 py-2 text-foreground ${errors[field] ? "border-destructive" : "border-border"}`;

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
        className="relative w-full max-w-lg bg-card text-card-foreground border border-border rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border/80 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <h3
                id={`${FORM_ID}-title`}
                className="text-base font-bold text-foreground"
              >
                Record payment
              </h3>
              <p className="text-xs text-muted-foreground">
                Invoice {invoice.invoice_number} • {invoice.client_company}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground bg-muted border border-border rounded">
              ESC
            </kbd>
            <button
              type="button"
              onClick={requestClose}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Form */}
        <form
          id={FORM_ID}
          noValidate
          onSubmit={handleSubmit}
          className="p-6 space-y-4"
        >
          {/* Summary Box */}
          <div className="p-3.5 bg-muted/30 border border-border/60 rounded-xl flex items-center justify-between text-xs">
            <div>
              <span className="text-muted-foreground">
                Net Invoice Payable:
              </span>
              <p className="font-bold text-foreground text-sm">
                {formatAED(invoice.net_payable)}
              </p>
            </div>
            <div className="text-right">
              <span className="text-muted-foreground">
                Current Balance Due:
              </span>
              <p className="font-bold text-amber-400 text-sm">
                {formatAED(invoice.balance_due)}
              </p>
            </div>
          </div>

          {/* Payment Amount */}
          <div className="space-y-1.5">
            <label
              htmlFor={`${FORM_ID}-amount`}
              className="text-xs font-semibold text-foreground"
            >
              Payment amount received (AED) *
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min={0.01}
              max={invoice.balance_due}
              value={values.amount}
              onChange={set("amount")}
              {...fieldA11y(FORM_ID, "amount", errors)}
              className={`${inputClass("amount")} text-sm font-semibold rounded-xl py-2.5`}
            />
            <FieldError formId={FORM_ID} field="amount" errors={errors} />
          </div>

          {/* Payment Method */}
          <fieldset>
            <legend className="sr-only">Payment method</legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {PAYMENT_METHODS.map((method) => (
                <button
                  key={method}
                  type="button"
                  aria-pressed={values.method === method}
                  onClick={() =>
                    setValues((current) => ({ ...current, method }))
                  }
                  className={`p-2.5 rounded-xl border text-center font-medium transition-all ${
                    values.method === method
                      ? "bg-primary/10 border-primary text-primary"
                      : "bg-muted/30 border-border/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {PAYMENT_METHOD_LABELS[method]}
                </button>
              ))}
            </div>
          </fieldset>

          {/* Reference & Bank */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-reference`}
                className="text-muted-foreground font-medium"
              >
                Reference / cheque no. *
              </label>
              <input
                type="text"
                maxLength={80}
                value={values.reference}
                onChange={set("reference")}
                placeholder="e.g. TRF-482913"
                {...fieldA11y(FORM_ID, "reference", errors)}
                className={inputClass("reference")}
              />
              <FieldError formId={FORM_ID} field="reference" errors={errors} />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${FORM_ID}-bankName`}
                className="text-muted-foreground font-medium"
              >
                Bank deposited
              </label>
              <input
                type="text"
                maxLength={120}
                value={values.bankName}
                onChange={set("bankName")}
                {...fieldA11y(FORM_ID, "bankName", errors)}
                className={inputClass("bankName")}
              />
              <FieldError formId={FORM_ID} field="bankName" errors={errors} />
            </div>
          </div>

          {/* Payment Date */}
          <div className="space-y-1.5 text-xs">
            <label
              htmlFor={`${FORM_ID}-paidOn`}
              className="text-muted-foreground font-medium"
            >
              Collection date *
            </label>
            <input
              type="date"
              max={todayInput()}
              value={values.paidOn}
              onChange={set("paidOn")}
              {...fieldA11y(FORM_ID, "paidOn", errors)}
              className={inputClass("paidOn")}
            />
            <FieldError formId={FORM_ID} field="paidOn" errors={errors} />
          </div>

          {/* Receipt Notes */}
          <div className="space-y-1.5 text-xs">
            <label
              htmlFor={`${FORM_ID}-notes`}
              className="text-muted-foreground font-medium"
            >
              Receipt notes
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={values.notes}
              onChange={set("notes")}
              {...fieldA11y(FORM_ID, "notes", errors)}
              className={`${inputClass("notes")} p-2.5`}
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

          {/* Actions */}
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
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? "Recording…" : "Record payment"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
