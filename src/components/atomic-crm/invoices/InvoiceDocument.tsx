import type { ReactNode } from "react";
import type { Invoice } from "../types";
import {
  DocumentTitle,
  PartyBlock,
  SignatureBlock,
} from "../documents/DocumentParts";
import { formatAED } from "../documents/printing";
import type { Letterhead } from "../documents/letterheads";
import { invoiceTitle, isProforma } from "./invoiceType";

interface InvoiceDocumentProps {
  invoice: Invoice;
  letterhead: Letterhead | null;
}

const percent = (rate: number | undefined, fallback: number) =>
  Math.round((rate ?? fallback) * 100);

const Row = ({
  label,
  value,
  strong = false,
}: {
  label: ReactNode;
  value: string;
  strong?: boolean;
}) => (
  <div
    className={`flex justify-between gap-4 ${strong ? "border-t-2 border-[var(--doc-ink)] pt-1 text-[13px] font-black" : ""}`}
  >
    <dt>{label}</dt>
    <dd className="tabular-nums">{value}</dd>
  </div>
);

/** Number, dates and TRN; a tax invoice names the proforma it came from. */
const documentFacts = (invoice: Invoice): Array<[string, ReactNode]> => {
  const trn: [string, ReactNode] = ["TRN", invoice.trn_number || "—"];
  if (isProforma(invoice)) {
    return [
      ["Proforma no.", invoice.invoice_number],
      ["Date", invoice.issue_date],
      ["Due date", invoice.due_date],
      trn,
    ];
  }
  return [
    ["Invoice no.", invoice.invoice_number],
    ["Date", invoice.tax_invoice_date ?? invoice.issue_date],
    invoice.proforma_number
      ? ["Proforma ref", invoice.proforma_number]
      : ["Due date", invoice.due_date],
    ...(invoice.proforma_number && invoice.payment_date
      ? [["Paid on", invoice.payment_date] as [string, ReactNode]]
      : []),
    trn,
  ];
};

/** The proforma or tax invoice as the client receives it. */
export const InvoiceDocument = ({
  invoice,
  letterhead,
}: InvoiceDocumentProps) => {
  const vatPercent = percent(invoice.vat_rate, 0.05);
  const retentionPercent = percent(invoice.retention_rate, 0.1);
  const hasBank = Boolean(invoice.bank_name || invoice.bank_iban);

  return (
    <div className="space-y-4 text-[11px] leading-relaxed">
      <DocumentTitle
        title={invoiceTitle(invoice)}
        companyName={invoice.company_name}
        letterhead={letterhead}
        facts={documentFacts(invoice)}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
        <PartyBlock heading="Bill to">
          <p className="text-[13px] font-bold">{invoice.client_name}</p>
          {invoice.client_company &&
            invoice.client_company !== invoice.client_name && (
              <p>{invoice.client_company}</p>
            )}
          {invoice.client_trn && <p>TRN: {invoice.client_trn}</p>}
          {invoice.client_phone && <p>Mobile: {invoice.client_phone}</p>}
          {invoice.client_email && <p>Email: {invoice.client_email}</p>}
        </PartyBlock>
        <PartyBlock heading="Project">
          <p className="text-[13px] font-bold">{invoice.project_name || "—"}</p>
          {invoice.quotation_ref && (
            <p>Quotation ref: {invoice.quotation_ref}</p>
          )}
          <p>Currency: UAE Dirham (AED)</p>
        </PartyBlock>
      </div>

      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-[var(--doc-ink)] text-white">
            <th className="px-2 py-2 font-semibold">Description</th>
            <th className="w-32 px-2 py-2 text-right font-semibold">
              Amount (AED)
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-slate-200 align-top">
            <td className="px-2 py-1">
              Progress billing as per the agreed payment milestone
            </td>
            <td className="px-2 py-1 text-right font-semibold tabular-nums">
              {formatAED(invoice.gross_amount)}
            </td>
          </tr>
        </tbody>
      </table>

      <dl className="ml-auto max-w-sm space-y-1 break-inside-avoid">
        <Row label="Subtotal" value={formatAED(invoice.gross_amount)} />
        <Row
          label={`VAT (${vatPercent}%)`}
          value={formatAED(invoice.vat_amount)}
        />
        {invoice.retention_amount > 0 && (
          <Row
            label={`Less retention (${retentionPercent}%)`}
            value={`-${formatAED(invoice.retention_amount)}`}
          />
        )}
        <Row
          label="Net payable (AED)"
          value={formatAED(invoice.net_payable)}
          strong
        />
        {invoice.amount_paid > 0 && (
          <>
            <Row
              label="Received to date"
              value={formatAED(invoice.amount_paid)}
            />
            <Row
              label="Balance due (AED)"
              value={formatAED(invoice.balance_due)}
              strong
            />
          </>
        )}
      </dl>

      {hasBank && (
        <PartyBlock heading="Bank transfer details">
          {invoice.bank_name && <p>Bank: {invoice.bank_name}</p>}
          {invoice.bank_iban && (
            <p>
              IBAN: <span className="font-semibold">{invoice.bank_iban}</span>
            </p>
          )}
        </PartyBlock>
      )}

      {invoice.notes && (
        <div className="break-inside-avoid">
          <p className="mb-0.5 font-bold">Notes</p>
          <p className="whitespace-pre-line text-slate-600">{invoice.notes}</p>
        </div>
      )}

      {isProforma(invoice) && (
        <p className="text-slate-600">
          This is a request for payment, not a tax invoice. A tax invoice is
          issued once it is paid in full.
        </p>
      )}

      <SignatureBlock
        companyName={invoice.company_name}
        letterhead={letterhead}
      />
    </div>
  );
};
