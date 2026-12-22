import type { Quotation } from "../types";
import {
  DocumentTitle,
  PartyBlock,
  SignatureBlock,
} from "../documents/DocumentParts";
import { formatAED } from "../documents/printing";
import type { Letterhead } from "../documents/letterheads";
import { quoteSubject } from "./quoteSubject";

interface QuoteDocumentProps {
  quote: Quotation;
  letterhead: Letterhead | null;
  leadNames: ReadonlyMap<string, string>;
}

/** The quotation as the client receives it. */
export const QuoteDocument = ({
  quote,
  letterhead,
  leadNames,
}: QuoteDocumentProps) => {
  const subject = quoteSubject(quote, leadNames);
  const vatPercent = Math.round((quote.vat_rate ?? 0.05) * 100);

  return (
    <div className="space-y-4 text-[11px] leading-relaxed">
      <DocumentTitle
        title="Quotation"
        companyName={quote.company_name}
        letterhead={letterhead}
        facts={[
          ["Quotation no.", quote.quote_number],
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
        <PartyBlock
          heading={subject?.label === "Project" ? "Project" : "Subject"}
        >
          <p className="text-[13px] font-bold">
            {subject?.name ?? "Commercial proposal"}
          </p>
          <p>Currency: UAE Dirham (AED)</p>
          <p>VAT: {vatPercent}% UAE VAT</p>
        </PartyBlock>
      </div>

      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[520px] border-collapse text-left print:min-w-0">
          <thead>
            <tr className="bg-[var(--doc-ink)] text-white">
              <th className="w-8 px-2 py-2 text-center font-semibold">#</th>
              <th className="px-2 py-2 font-semibold">Description of works</th>
              <th className="w-14 px-2 py-2 text-center font-semibold">Unit</th>
              <th className="w-12 px-2 py-2 text-center font-semibold">Qty</th>
              <th className="w-24 px-2 py-2 text-right font-semibold">
                Rate (AED)
              </th>
              <th className="w-28 px-2 py-2 text-right font-semibold">
                Amount (AED)
              </th>
            </tr>
          </thead>
          <tbody>
            {quote.line_items.map((item, idx) => (
              <tr
                key={item.id}
                className="border-b border-slate-200 align-top break-inside-avoid"
              >
                <td className="px-2 py-1 text-center text-slate-500">
                  {idx + 1}
                </td>
                <td className="px-2 py-1 whitespace-pre-line">
                  {item.description}
                </td>
                <td className="px-2 py-1 text-center">{item.unit}</td>
                <td className="px-2 py-1 text-center tabular-nums">
                  {item.quantity}
                </td>
                <td className="px-2 py-1 text-right tabular-nums">
                  {formatAED(item.unit_price)}
                </td>
                <td className="px-2 py-1 text-right font-semibold tabular-nums">
                  {formatAED(item.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2 break-inside-avoid">
        <div>
          {quote.payment_milestones.length > 0 && (
            <>
              <p className="mb-1 font-bold">Payment terms</p>
              <ul className="space-y-0.5">
                {quote.payment_milestones.map((milestone, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>
                      <strong>{milestone.percentage}%</strong>{" "}
                      {milestone.description}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatAED(milestone.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <dl className="space-y-1">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="tabular-nums">{formatAED(quote.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>VAT ({vatPercent}%)</dt>
            <dd className="tabular-nums">{formatAED(quote.vat_amount)}</dd>
          </div>
          <div className="flex justify-between border-t-2 border-[var(--doc-ink)] pt-1 text-[13px] font-black">
            <dt>Total (AED)</dt>
            <dd className="tabular-nums">{formatAED(quote.total_amount)}</dd>
          </div>
        </dl>
      </div>

      {quote.notes && (
        <div className="break-inside-avoid">
          <p className="mb-0.5 font-bold">Terms and conditions</p>
          <p className="whitespace-pre-line text-slate-600">{quote.notes}</p>
        </div>
      )}

      <SignatureBlock
        companyName={quote.company_name}
        letterhead={letterhead}
        counterparty="Accepted by the client"
      />
    </div>
  );
};
