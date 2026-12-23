import type { Quotation } from "../types";
import { formatAED } from "../documents/printing";

interface QuotePricingProps {
  quote: Pick<
    Quotation,
    | "line_items"
    | "subtotal"
    | "vat_rate"
    | "vat_amount"
    | "total_amount"
    | "payment_milestones"
  >;
  /** One service charge for the whole scope reads as a short list. */
  compact: boolean;
}

const vatLabel = (rate: number | undefined) =>
  `${Math.round((rate ?? 0.05) * 10000) / 100}% VAT`;

/** Prices, VAT, total and the payment schedule. */
export const QuotePricing = ({ quote, compact }: QuotePricingProps) => (
  <div className="space-y-2">
    {compact ? (
      <ul className="space-y-0.5 pl-1">
        <li>
          ➢ {quote.line_items[0]?.description}:{" "}
          <strong className="tabular-nums">
            {formatAED(quote.line_items[0]?.total ?? quote.subtotal)}
          </strong>
        </li>
        <li>
          ➢ {vatLabel(quote.vat_rate)}:{" "}
          <strong className="tabular-nums">
            {formatAED(quote.vat_amount)}
          </strong>
        </li>
        <li className="font-bold underline underline-offset-2">
          ➢ Total:{" "}
          <span className="tabular-nums">{formatAED(quote.total_amount)}</span>
        </li>
      </ul>
    ) : (
      <>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[520px] border-collapse text-left print:min-w-0">
            <thead>
              <tr className="bg-[var(--doc-ink)] text-white">
                <th className="w-8 px-2 py-2 text-center font-semibold">#</th>
                <th className="px-2 py-2 font-semibold">Description</th>
                <th className="w-14 px-2 py-2 text-center font-semibold">
                  Unit
                </th>
                <th className="w-12 px-2 py-2 text-center font-semibold">
                  Qty
                </th>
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
        <dl className="ml-auto max-w-xs space-y-1 break-inside-avoid">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="tabular-nums">{formatAED(quote.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>{vatLabel(quote.vat_rate)}</dt>
            <dd className="tabular-nums">{formatAED(quote.vat_amount)}</dd>
          </div>
          <div className="flex justify-between border-t-2 border-[var(--doc-ink)] pt-1 text-[13px] font-black">
            <dt>Total (AED)</dt>
            <dd className="tabular-nums">{formatAED(quote.total_amount)}</dd>
          </div>
        </dl>
      </>
    )}

    {quote.payment_milestones.length > 0 && (
      <ul className="space-y-0.5 pl-1 break-inside-avoid">
        {quote.payment_milestones.map((milestone, i) => (
          <li key={milestone.id ?? i} className="font-semibold">
            ➢{" "}
            {milestone.type === "fixed"
              ? formatAED(milestone.amount)
              : `${milestone.percentage}%`}{" "}
            {milestone.description}
            {milestone.type !== "fixed" && (
              <span className="font-normal text-slate-500 tabular-nums">
                {" "}
                ({formatAED(milestone.amount)})
              </span>
            )}
            {milestone.due_date && (
              <span className="font-normal text-slate-500">
                {" "}
                · due {milestone.due_date}
              </span>
            )}
          </li>
        ))}
      </ul>
    )}
  </div>
);
