import type { Quotation, QuoteSectionItem, QuoteTermsContent } from "../types";
import {
  DocumentTitle,
  PartyBlock,
  SignatureBlock,
} from "../documents/DocumentParts";
import type { Letterhead } from "../documents/letterheads";
import { GeneralTermsSection } from "./terms/GeneralTermsSection";
import { QuotePricing } from "./QuotePricing";
import { quoteSubject } from "./quoteSubject";

/** What the document needs: a saved quotation or a form preview. */
export type QuoteDocumentData = Omit<
  Quotation,
  "id" | "created_at" | "updated_at"
>;

interface QuoteDocumentProps {
  quote: QuoteDocumentData;
  letterhead: Letterhead | null;
  leadNames: ReadonlyMap<string, string>;
  /**
   * General terms for a quotation that carries none of its own (saved before
   * master terms existed): its company's published terms.
   */
  generalTerms?: Pick<QuoteTermsContent, "preamble" | "clauses"> | null;
}

const SectionHeading = ({ children }: { children: React.ReactNode }) => (
  <h3 className="font-bold underline underline-offset-2 break-after-avoid">
    {children}
  </h3>
);

const ItemList = ({
  items,
  numbered,
  marker,
}: {
  items: QuoteSectionItem[];
  numbered?: boolean;
  marker: string;
}) => {
  const Tag = numbered ? "ol" : "ul";
  return (
    <Tag className={`space-y-1 ${numbered ? "list-decimal pl-5" : "pl-1"}`}>
      {items.map((item) => (
        <li key={item.id} className="break-inside-avoid">
          {!numbered && <span aria-hidden="true">{marker} </span>}
          <span className="whitespace-pre-line">{item.text}</span>
          {item.note && (
            <span className="block whitespace-pre-line pl-4 text-slate-500">
              {item.note}
            </span>
          )}
        </li>
      ))}
    </Tag>
  );
};

/** The quotation as the client receives it. */
export const QuoteDocument = ({
  quote,
  letterhead,
  leadNames,
  generalTerms = null,
}: QuoteDocumentProps) => {
  const subject = quoteSubject(quote, leadNames);
  const terms = quote.terms_snapshot ?? null;
  const general = terms ?? generalTerms;
  const scope = quote.scope_items ?? [];
  const exclusions = quote.exclusion_items ?? [];
  const projectName = quote.project_name || subject?.name;
  const signatory = [terms?.signatory_name, terms?.signatory_title]
    .filter(Boolean)
    .join(terms?.signatory_name ? " · " : "");

  return (
    <div className="space-y-4 text-[11px] leading-relaxed">
      <DocumentTitle
        title={general || scope.length > 0 ? "Work quotation" : "Quotation"}
        companyName={quote.company_name}
        letterhead={letterhead}
        facts={[
          ["Ref no.", quote.quote_number || "Assigned on save"],
          ["Date", quote.issue_date],
          ["Valid until", quote.valid_until],
          ["TRN", quote.trn_number || "—"],
        ]}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
        <PartyBlock heading="To">
          <p className="text-[13px] font-bold">{quote.client_name}</p>
          {quote.client_company &&
            quote.client_company !== quote.client_name && (
              <p>{quote.client_company}</p>
            )}
          {quote.client_phone && <p>Mobile: {quote.client_phone}</p>}
          {quote.client_email && <p>Email: {quote.client_email}</p>}
        </PartyBlock>
        <PartyBlock heading="Project">
          <p className="text-[13px] font-bold">
            {projectName ?? "Commercial proposal"}
          </p>
          {quote.project_location && <p>Location: {quote.project_location}</p>}
          {quote.project_category && <p>Category: {quote.project_category}</p>}
          <p>Currency: UAE Dirham (AED)</p>
        </PartyBlock>
      </div>

      {terms?.introduction && (
        <p className="whitespace-pre-line">{terms.introduction}</p>
      )}

      {scope.length > 0 && (
        <section className="space-y-1.5">
          <SectionHeading>
            Scope of works
            {quote.scope_title ? ` – ${quote.scope_title}` : ""}
          </SectionHeading>
          <ItemList
            items={scope}
            numbered={quote.scope_style === "numbered"}
            marker="❖"
          />
        </section>
      )}

      {exclusions.length > 0 && (
        <section className="space-y-1.5">
          <SectionHeading>Exclusions</SectionHeading>
          <ItemList items={exclusions} marker="–" />
        </section>
      )}

      <section className="space-y-1.5">
        {(general || scope.length > 0) && (
          <SectionHeading>Payment &amp; terms</SectionHeading>
        )}
        <QuotePricing
          quote={quote}
          compact={scope.length > 0 && quote.line_items.length === 1}
        />
        {terms && quote.notes && (
          <p className="whitespace-pre-line break-inside-avoid">
            {quote.notes}
          </p>
        )}
      </section>

      {!terms && quote.notes && (
        <div className="break-inside-avoid">
          <p className="mb-0.5 font-bold">Terms and conditions</p>
          <p className="whitespace-pre-line text-slate-600">{quote.notes}</p>
        </div>
      )}

      {general && <GeneralTermsSection terms={general} />}

      {terms?.closing && (
        <p className="whitespace-pre-line break-inside-avoid">
          {terms.closing}
        </p>
      )}

      <div className="space-y-1 break-inside-avoid">
        {terms && <p>Sincerely,</p>}
        <SignatureBlock
          companyName={quote.company_name}
          letterhead={letterhead}
          counterparty="Accepted by the client"
          signatory={signatory}
        />
      </div>
    </div>
  );
};
