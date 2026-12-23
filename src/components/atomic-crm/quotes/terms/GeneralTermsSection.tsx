import type { QuoteTermsContent } from "../../types";

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

interface GeneralTermsSectionProps {
  terms: Pick<QuoteTermsContent, "preamble" | "clauses">;
}

/** The master "General terms & conditions", numbered, as the client reads them. */
export const GeneralTermsSection = ({ terms }: GeneralTermsSectionProps) => {
  if (terms.clauses.length === 0 && !terms.preamble) return null;
  return (
    <section aria-labelledby="quote-general-terms" className="space-y-1.5">
      <h3
        id="quote-general-terms"
        className="font-bold underline underline-offset-2 break-after-avoid"
      >
        General terms &amp; conditions
      </h3>
      {terms.preamble && (
        <p className="whitespace-pre-line">{terms.preamble}</p>
      )}
      <ol className="list-decimal space-y-1 pl-5">
        {terms.clauses.map((clause) => (
          <li key={clause.id} className="break-inside-avoid pl-1">
            <span className="whitespace-pre-line">{clause.text}</span>
            {clause.items && clause.items.length > 0 && (
              <ol className="mt-0.5 space-y-0.5 pl-4">
                {clause.items.map((item, i) => (
                  <li key={i} className="whitespace-pre-line">
                    {LETTERS[i] ?? i + 1}) {item}
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
};
