import type { Quotation } from "../types";

// A plain space after "AED" lets a long total wrap there on a phone, never
// inside the number.
const formatAED = (value: number) =>
  new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    maximumFractionDigits: 0,
  })
    .format(value)
    .replace(/\u00a0/g, " ");

const sum = (quotes: Quotation[]) =>
  quotes.reduce((total, q) => total + (q.total_amount || 0), 0);

const Figure = ({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) => (
  <div className="min-w-0 bg-card px-3 py-3 sm:px-4">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 text-base font-semibold tabular-nums sm:text-lg">
      {value}
    </dd>
    <dd className="text-xs text-muted-foreground">{detail}</dd>
  </div>
);

const count = (n: number) => `${n} ${n === 1 ? "quotation" : "quotations"}`;

/** Pipeline figures for the quotations in view. */
export const QuotesSummary = ({ quotes }: { quotes: Quotation[] }) => {
  const drafts = quotes.filter((q) => q.status === "draft");
  const sent = quotes.filter((q) => q.status === "sent");
  const approved = quotes.filter((q) => q.status === "approved");
  const rejected = quotes.filter((q) => q.status === "rejected");
  const decided = approved.length + rejected.length;

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
      <Figure
        label="Drafts"
        value={formatAED(sum(drafts))}
        detail={count(drafts.length)}
      />
      <Figure
        label="Awaiting client"
        value={formatAED(sum(sent))}
        detail={count(sent.length)}
      />
      <Figure
        label="Approved"
        value={formatAED(sum(approved))}
        detail={count(approved.length)}
      />
      <Figure
        label="Win rate"
        value={
          decided ? `${Math.round((approved.length / decided) * 100)}%` : "—"
        }
        detail={
          decided
            ? `${approved.length} of ${decided} decided`
            : "No decisions yet"
        }
      />
    </dl>
  );
};
