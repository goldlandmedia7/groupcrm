import { FileText } from "lucide-react";
import type { QuoteTermsSnapshot } from "../types";
import { FieldError } from "../misc/validation/FieldError";
import { fieldA11y, type FieldErrors } from "../misc/validation/formErrors";
import { formatAED } from "../documents/printing";
import type { QuoteFormInput } from "./quoteSchema";
import { LineItemsTable } from "./LineItemsTable";
import { PaymentScheduleEditor } from "./PaymentScheduleEditor";
import { GeneralTermsSection } from "./terms/GeneralTermsSection";

type ListField = "scopeItems" | "exclusionItems" | "lineItems" | "milestones";

interface QuotePaymentStepProps {
  formId: string;
  values: QuoteFormInput;
  errors: FieldErrors;
  totals: { subtotal: number; vat: number; total: number };
  terms: QuoteTermsSnapshot | null;
  termsLoading: boolean;
  isEditing: boolean;
  update: <K extends keyof QuoteFormInput>(
    field: K,
    value: QuoteFormInput[K],
  ) => void;
  updateList: <K extends ListField>(field: K, value: QuoteFormInput[K]) => void;
  clearError: (field: string) => void;
}

/** Step 4: prices, VAT, payment schedule and the attached general terms. */
export const QuotePaymentStep = ({
  formId,
  values,
  errors,
  totals,
  terms,
  termsLoading,
  isEditing,
  update,
  updateList,
  clearError,
}: QuotePaymentStepProps) => (
  <div className="space-y-5">
    <LineItemsTable
      formId={formId}
      items={values.lineItems}
      errors={errors}
      onChange={(items) => updateList("lineItems", items)}
      onFieldEdited={clearError}
    />

    <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_18rem]">
      <PaymentScheduleEditor
        formId={formId}
        milestones={values.milestones}
        total={totals.total}
        errors={errors}
        onChange={(milestones) => updateList("milestones", milestones)}
      />
      <div className="h-fit space-y-2 rounded-xl border border-border bg-muted/30 p-4">
        <div className="flex justify-between text-muted-foreground">
          <span>Service charge</span>
          <span className="font-medium tabular-nums text-foreground">
            {formatAED(totals.subtotal)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-muted-foreground">
          <label htmlFor={`${formId}-vatPercent`}>VAT %</label>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step="0.01"
            value={String(values.vatPercent)}
            onChange={(e) => update("vatPercent", e.target.value)}
            {...fieldA11y(formId, "vatPercent", errors)}
            className={`w-20 rounded-lg border bg-background px-2 py-1 text-right tabular-nums text-foreground ${errors.vatPercent ? "border-destructive" : "border-border"}`}
          />
          <span className="font-medium tabular-nums text-foreground">
            {formatAED(totals.vat)}
          </span>
        </div>
        <FieldError formId={formId} field="vatPercent" errors={errors} />
        <div className="flex justify-between border-t border-border pt-2 text-sm font-semibold text-foreground">
          <span>Total (AED)</span>
          <span className="tabular-nums">{formatAED(totals.total)}</span>
        </div>
      </div>
    </div>

    <div className="space-y-1">
      <label
        htmlFor={`${formId}-notes`}
        className="font-semibold text-muted-foreground"
      >
        Additional payment conditions (optional)
      </label>
      <textarea
        rows={2}
        maxLength={2000}
        placeholder="e.g. Balance is due on drawing approval from DM and DCD, not on completion."
        value={values.notes}
        onChange={(e) => update("notes", e.target.value)}
        {...fieldA11y(formId, "notes", errors)}
        className={`w-full rounded-lg border bg-background px-3 py-2 text-foreground ${errors.notes ? "border-destructive" : "border-border"}`}
      />
      <FieldError formId={formId} field="notes" errors={errors} />
    </div>

    <details className="rounded-xl border border-border bg-muted/10 p-3">
      <summary className="flex cursor-pointer items-center gap-2 font-semibold text-foreground">
        <FileText className="h-4 w-4 text-muted-foreground" />
        {termsLoading
          ? "Loading the general terms…"
          : terms
            ? `General terms & conditions: version ${terms.version} ${isEditing ? "(as issued)" : "will be attached"}`
            : isEditing
              ? "This quotation was issued without master general terms."
              : "This company has no published general terms yet."}
      </summary>
      <div className="mt-2 text-muted-foreground">
        {terms ? (
          <>
            <p className="mb-2">
              {isEditing
                ? "A quotation keeps the terms it was issued with, even when the master terms change."
                : "These are the company's master terms. Only an administrator can change them, under Quotes → General terms."}
            </p>
            <div className="rounded-lg bg-background p-3 text-foreground">
              <GeneralTermsSection terms={terms} />
            </div>
          </>
        ) : (
          !isEditing && (
            <p>
              An administrator can publish them under Quotes → General terms.
            </p>
          )
        )}
      </div>
    </details>
  </div>
);
