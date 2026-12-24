import { AlertTriangle } from "lucide-react";
import type { Deal, Quotation, QuoteTermsSnapshot } from "../types";
import { validateForm } from "../misc/validation/formErrors";
import { PrintableDocument } from "../documents/PrintableDocument";
import { letterheadFor } from "../documents/letterheads";
import { leadNameMap } from "./quoteSubject";
import { quoteSchema, type QuoteFormInput } from "./quoteSchema";
import { buildQuotation } from "./quoteFormModel";
import { QuoteDocument } from "./QuoteDocument";
import { useGeneralTerms } from "./terms/useGeneralTerms";

interface QuotePreviewStepProps {
  values: QuoteFormInput;
  original?: Quotation | null;
  terms: QuoteTermsSnapshot | null;
  companyName: string;
  /** Company slug, for the letterhead. */
  operatingCompany: string;
  leads: Deal[];
  onGoTo: (field: string) => void;
}

/** Step 5: the quotation exactly as the client will receive it. */
export const QuotePreviewStep = ({
  values,
  original,
  terms,
  companyName,
  operatingCompany,
  leads,
  onGoTo,
}: QuotePreviewStepProps) => {
  // An edited quotation saved before master terms existed still previews them.
  const { generalTerms } = useGeneralTerms(original?.tenant_id, terms);
  const result = validateForm(quoteSchema, values);
  if (!result.success) {
    const problems = Object.entries(result.errors);
    return (
      <div
        role="alert"
        className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-4"
      >
        <p className="flex items-center gap-2 font-semibold text-destructive">
          <AlertTriangle className="h-4 w-4" />
          Fix {problems.length === 1 ? "this" : "these"} before previewing
        </p>
        <ul className="space-y-1">
          {problems.map(([field, message]) => (
            <li key={field}>
              <button
                type="button"
                onClick={() => onGoTo(field)}
                className="text-left underline underline-offset-2 hover:text-foreground"
              >
                {message}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const data = result.data;
  const lead = leads.find((l) => String(l.id) === data.dealId);
  const draft = buildQuotation(data, {
    original,
    companyName,
    leadId: lead?.id,
    terms,
  });
  const company = original?.operating_company ?? operatingCompany;
  const letterhead = letterheadFor(company);
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground">
        {original
          ? "Preview with your changes. Save, then use Print / Save PDF on the quotation."
          : "Preview. A blank quotation number is assigned when you save; then use Print / Save PDF."}
      </p>
      <PrintableDocument letterhead={letterhead}>
        <QuoteDocument
          quote={{
            ...draft,
            quote_number: draft.quote_number ?? original?.quote_number ?? "",
            operating_company: company as Quotation["operating_company"],
          }}
          letterhead={letterhead}
          leadNames={leadNameMap(leads)}
          generalTerms={generalTerms}
        />
      </PrintableDocument>
    </div>
  );
};
