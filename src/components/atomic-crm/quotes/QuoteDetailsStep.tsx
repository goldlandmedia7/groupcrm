import type { Deal } from "../types";
import { FieldError } from "../misc/validation/FieldError";
import { fieldA11y, type FieldErrors } from "../misc/validation/formErrors";
import {
  PROJECT_CATEGORIES,
  VALIDITY_OPTIONS,
  type QuoteFormInput,
} from "./quoteSchema";

interface Company {
  id: number | string;
  tenant_id?: number | null;
  legal_name?: string | null;
  name?: string | null;
}

interface QuoteDetailsStepProps {
  formId: string;
  values: QuoteFormInput;
  errors: FieldErrors;
  isEditing: boolean;
  companies: Company[];
  leads: Deal[];
  update: <K extends keyof QuoteFormInput>(
    field: K,
    value: QuoteFormInput[K],
  ) => void;
  onChooseLead: (dealId: string) => void;
}

const fieldClass = (errors: FieldErrors, field: string, extra = "") =>
  `w-full px-3 py-2 rounded-lg bg-background border text-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60 ${errors[field] ? "border-destructive" : "border-border"} ${extra}`;

/** Step 1: issuing company, client and project. */
export const QuoteDetailsStep = ({
  formId,
  values,
  errors,
  isEditing,
  companies,
  leads,
  update,
  onChooseLead,
}: QuoteDetailsStepProps) => {
  const text = (field: keyof QuoteFormInput) => ({
    value: String(values[field] ?? ""),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      update(field, e.target.value as never),
    ...fieldA11y(formId, field, errors),
  });
  const label = (field: string, children: React.ReactNode) => (
    <label
      htmlFor={`${formId}-${field}`}
      className="font-semibold text-muted-foreground"
    >
      {children}
    </label>
  );
  const validityOptions = [
    ...new Set([...VALIDITY_OPTIONS, Number(values.validDays)]),
  ].sort((a, b) => a - b);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-border/60 bg-muted/20 p-4 md:grid-cols-5">
        <div className="space-y-1 md:col-span-2">
          {label("tenantId", "Issuing company *")}
          <select
            {...text("tenantId")}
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
          <FieldError formId={formId} field="tenantId" errors={errors} />
        </div>
        <div className="space-y-1">
          {label("trnNumber", "Company TRN")}
          <input
            type="text"
            inputMode="numeric"
            maxLength={20}
            placeholder="15 digits"
            {...text("trnNumber")}
            className={fieldClass(errors, "trnNumber", "tabular-nums")}
          />
          <FieldError formId={formId} field="trnNumber" errors={errors} />
        </div>
        <div className="space-y-1">
          {label("issueDate", "Quotation date *")}
          <input
            type="date"
            {...text("issueDate")}
            disabled={isEditing}
            className={fieldClass(errors, "issueDate", "tabular-nums")}
          />
          <FieldError formId={formId} field="issueDate" errors={errors} />
        </div>
        <div className="space-y-1">
          {label("validDays", "Valid for")}
          <select
            {...text("validDays")}
            className={fieldClass(errors, "validDays")}
          >
            {validityOptions.map((days) => (
              <option key={days} value={days}>
                {days} days
              </option>
            ))}
          </select>
          <FieldError formId={formId} field="validDays" errors={errors} />
        </div>
        <div className="space-y-1 md:col-span-2">
          {label("quoteNumber", "Quotation number")}
          <input
            type="text"
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            placeholder={isEditing ? "" : "Assigned automatically"}
            {...text("quoteNumber")}
            aria-describedby={[
              text("quoteNumber")["aria-describedby"],
              `${formId}-quoteNumber-hint`,
            ]
              .filter(Boolean)
              .join(" ")}
            className={fieldClass(errors, "quoteNumber", "tabular-nums")}
          />
          <FieldError formId={formId} field="quoteNumber" errors={errors} />
        </div>
        <p
          id={`${formId}-quoteNumber-hint`}
          className="self-end text-xs text-muted-foreground md:col-span-3 md:pb-2"
        >
          Leave blank to number it automatically, or enter the number from a
          quote made in Word or Excel, for example GLE-412-NOV-2026.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div className="space-y-1">
          {label("dealId", "Lead / enquiry")}
          <select
            {...text("dealId")}
            onChange={(e) => onChooseLead(e.target.value)}
            className={fieldClass(errors, "dealId")}
          >
            <option value="">No lead</option>
            {leads.map((lead) => (
              <option key={lead.id} value={String(lead.id)}>
                {lead.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1 md:col-span-3">
          {label("projectName", "Project")}
          <input
            type="text"
            maxLength={200}
            placeholder="e.g. Authority approvals for proposed mezzanine floor"
            {...text("projectName")}
            className={fieldClass(errors, "projectName")}
          />
          <FieldError formId={formId} field="projectName" errors={errors} />
        </div>
        <div className="space-y-1 md:col-span-2">
          {label("projectLocation", "Location")}
          <input
            type="text"
            maxLength={200}
            placeholder="e.g. Dubai"
            {...text("projectLocation")}
            className={fieldClass(errors, "projectLocation")}
          />
          <FieldError formId={formId} field="projectLocation" errors={errors} />
        </div>
        <div className="space-y-1 md:col-span-2">
          {label("projectCategory", "Category")}
          <input
            type="text"
            maxLength={100}
            list={`${formId}-categories`}
            placeholder="Choose or type a category"
            {...text("projectCategory")}
            className={fieldClass(errors, "projectCategory")}
          />
          <datalist id={`${formId}-categories`}>
            {PROJECT_CATEGORIES.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <FieldError formId={formId} field="projectCategory" errors={errors} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div className="space-y-1">
          {label("clientName", "Client contact name *")}
          <input
            type="text"
            maxLength={200}
            placeholder="e.g. Eng. Tariq Al-Falasi"
            {...text("clientName")}
            className={fieldClass(errors, "clientName")}
          />
          <FieldError formId={formId} field="clientName" errors={errors} />
        </div>
        <div className="space-y-1">
          {label("clientCompany", "Client organisation")}
          <input
            type="text"
            maxLength={200}
            placeholder="e.g. Al Falasi Properties LLC"
            {...text("clientCompany")}
            className={fieldClass(errors, "clientCompany")}
          />
          <FieldError formId={formId} field="clientCompany" errors={errors} />
        </div>
        <div className="space-y-1">
          {label("clientPhone", "WhatsApp / phone")}
          <input
            type="tel"
            inputMode="tel"
            placeholder="+971 50 123 4567"
            {...text("clientPhone")}
            className={fieldClass(errors, "clientPhone", "tabular-nums")}
          />
          <FieldError formId={formId} field="clientPhone" errors={errors} />
        </div>
        <div className="space-y-1">
          {label("clientEmail", "Client email")}
          <input
            type="email"
            placeholder="client@company.ae"
            {...text("clientEmail")}
            className={fieldClass(errors, "clientEmail")}
          />
          <FieldError formId={formId} field="clientEmail" errors={errors} />
        </div>
      </div>
    </div>
  );
};
