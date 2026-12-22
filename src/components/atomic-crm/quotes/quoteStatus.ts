import type { Quotation } from "../types";
import { formatAED } from "../documents/printing";
import { quoteSubjectLine } from "./quoteSubject";

export type QuoteStatus = Quotation["status"];

export const QUOTE_STATUSES: ReadonlyArray<{
  id: QuoteStatus;
  label: string;
}> = [
  { id: "draft", label: "Draft" },
  { id: "sent", label: "Sent" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
];

export const quoteStatusLabel = (status: QuoteStatus): string =>
  QUOTE_STATUSES.find((s) => s.id === status)?.label ?? status;

/** Menu wording for moving a quotation to a status. */
export const STATUS_ACTION: Record<QuoteStatus, string> = {
  draft: "Move back to draft",
  sent: "Mark as sent",
  approved: "Mark as approved",
  rejected: "Mark as rejected",
};

/** Today as YYYY-MM-DD in local time, the format quotations store dates in. */
const todayIso = (): string => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** An open (draft or sent) quotation whose validity date has passed. */
export const isQuoteExpired = (
  quote: Pick<Quotation, "status" | "valid_until">,
  today: string = todayIso(),
): boolean =>
  (quote.status === "draft" || quote.status === "sent") &&
  Boolean(quote.valid_until) &&
  quote.valid_until < today;

const COMPANY_NAMES: Record<Quotation["operating_company"], string> = {
  goldland: "Goldland",
  abbadi: "Abbadi Tech",
  casavera: "Casavera",
};

export const companyShortName = (
  company: Quotation["operating_company"],
): string => COMPANY_NAMES[company] ?? company;

/** A WhatsApp link that opens a chat with the client, the summary filled in. */
export const quoteWhatsAppUrl = (
  quote: Quotation,
  leadNames: ReadonlyMap<string, string>,
): string => {
  const phone = (quote.client_phone ?? "").replace(/[^0-9]/g, "");
  const milestones = (quote.payment_milestones ?? [])
    .map((m) => `• ${m.percentage}% ${m.description}: ${formatAED(m.amount)}`)
    .join("\n");
  const message = [
    `*Quotation ${quote.quote_number}*`,
    quote.company_name,
    "",
    `Dear ${quote.client_name},`,
    "Please find the summary of our quotation below.",
    "",
    `${quoteSubjectLine(quote, leadNames)}*Date:* ${quote.issue_date}`,
    `*Valid until:* ${quote.valid_until}`,
    "",
    `Subtotal: ${formatAED(quote.subtotal)}`,
    `VAT: ${formatAED(quote.vat_amount)}`,
    `*Total: ${formatAED(quote.total_amount)}*`,
    ...(milestones ? ["", "*Payment terms*", milestones] : []),
    "",
    "Please reply here to confirm or to ask for any changes. Thank you.",
  ].join("\n");
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
};
