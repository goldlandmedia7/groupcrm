import type { QuoteTermsContent } from "../../types";
import { GeneralTermsSection } from "./GeneralTermsSection";

interface TermsPreviewProps {
  content: QuoteTermsContent;
  companyName: string;
}

/** The fixed parts of a quotation, as a client would read them. */
export const TermsPreview = ({ content, companyName }: TermsPreviewProps) => (
  <div className="space-y-3 rounded-lg border border-border bg-white p-5 text-[11px] leading-relaxed text-slate-800">
    {content.introduction && (
      <p className="whitespace-pre-line">{content.introduction}</p>
    )}
    <p className="rounded border border-dashed border-slate-300 p-2 text-center text-slate-500">
      Scope of works, exclusions and payment &amp; terms are written for each
      quotation.
    </p>
    <GeneralTermsSection terms={content} />
    {content.closing && (
      <p className="whitespace-pre-line">{content.closing}</p>
    )}
    <div>
      <p>Sincerely,</p>
      <p className="mt-6 font-semibold">
        {[content.signatory_name, content.signatory_title]
          .filter(Boolean)
          .join(content.signatory_name ? " · " : "") || "Authorised signatory"}
      </p>
      <p>{companyName}</p>
    </div>
  </div>
);
