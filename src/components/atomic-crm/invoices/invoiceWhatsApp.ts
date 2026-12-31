import type { Invoice } from "../types";
import { invoiceTitle } from "./invoiceType";

/**
 * WhatsApp messages for an invoice. Only real invoice data goes in: a missing
 * phone, project or bank detail is left out, never replaced by a sample value
 * (a client must never be told to pay into an account that is not ours).
 */

const RULE = "---------------------------------";

const formatAED = (value: number): string =>
  new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    maximumFractionDigits: 0,
  }).format(value);

const formatRate = (rate: number | null | undefined): string | null =>
  typeof rate === "number" && Number.isFinite(rate)
    ? `${Math.round(rate * 10000) / 100}%`
    : null;

const present = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** Digits only, or null when no usable number is saved on the invoice. */
export const whatsAppPhone = (
  phone: string | null | undefined,
): string | null => {
  const digits = (phone ?? "").replace(/[^0-9]/g, "");
  return digits.length >= 7 ? digits : null;
};

const bankLines = (invoice: Invoice, bullet: string): string[] => {
  const bank = present(invoice.bank_name);
  const iban = present(invoice.bank_iban);
  return [
    bank ? `${bullet}Bank: ${bank}` : null,
    iban ? `${bullet}IBAN: ${iban}` : null,
  ].filter((line): line is string => line !== null);
};

export const paymentReminderMessage = (invoice: Invoice): string => {
  const project = present(invoice.project_name);
  const bank = bankLines(invoice, "");
  return [
    `*PAYMENT REMINDER*`,
    `*${invoice.company_name}*`,
    `${invoiceTitle(invoice)}: *${invoice.invoice_number}*`,
    ...(project ? [`Project: ${project}`] : []),
    RULE,
    `Dear *${invoice.client_name}*,`,
    `This is a gentle reminder regarding the outstanding balance of *${formatAED(invoice.balance_due)}* due on *${invoice.due_date}*.`,
    ``,
    `• *Total Net Invoiced:* ${formatAED(invoice.net_payable)}`,
    `• *Payments Received:* ${formatAED(invoice.amount_paid)}`,
    `• *Balance Due:* *${formatAED(invoice.balance_due)}*`,
    ...(bank.length ? [``, `Please transfer to:`, ...bank] : []),
    RULE,
    `Thank you for your business!`,
  ].join("\n");
};

const STATUS_TEXT: Record<Invoice["status"], string> = {
  paid: "[PAID IN FULL]",
  partially_paid: "[PARTIALLY PAID]",
  pending: "[PAYMENT DUE]",
  overdue: "[PAYMENT DUE]",
};

export const invoiceNotificationMessage = (invoice: Invoice): string => {
  const project = present(invoice.project_name);
  const trn = present(invoice.trn_number);
  const clientCompany = present(invoice.client_company);
  const vat = formatRate(invoice.vat_rate);
  const retention = formatRate(invoice.retention_rate);
  const bank = bankLines(invoice, "• ");
  const title = invoiceTitle(invoice).toLowerCase();
  return [
    `*${invoiceTitle(invoice).toUpperCase()}*`,
    `*${invoice.company_name}*`,
    ...(trn ? [`TRN: ${trn}`] : []),
    RULE,
    `Dear *${invoice.client_name}*${clientCompany ? ` (${clientCompany})` : ""},`,
    project
      ? `Here are the ${title} details for *${project}*:`
      : `Here are the ${title} details:`,
    ``,
    `• *Invoice No:* ${invoice.invoice_number}`,
    `• *Status:* ${STATUS_TEXT[invoice.status] ?? "[PAYMENT DUE]"}`,
    `• *Issue Date:* ${invoice.issue_date}`,
    `• *Due Date:* ${invoice.due_date}`,
    ``,
    `• *Gross Amount:* ${formatAED(invoice.gross_amount)}`,
    `• *VAT${vat ? ` (${vat})` : ""}:* ${formatAED(invoice.vat_amount)}`,
    ...(invoice.retention_amount > 0
      ? [
          `• *Retention Held${retention ? ` (${retention})` : ""}:* -${formatAED(invoice.retention_amount)}`,
        ]
      : []),
    `• *Net Payable:* ${formatAED(invoice.net_payable)}`,
    `• *Total Received:* ${formatAED(invoice.amount_paid)}`,
    `• *Outstanding Balance Due:* *${formatAED(invoice.balance_due)}*`,
    ...(bank.length ? [``, `*Bank Transfer Details:*`, ...bank] : []),
    RULE,
    invoice.balance_due > 0
      ? `Please reply with payment transfer confirmation. Thank you!`
      : `Payment received in full. Thank you!`,
  ].join("\n");
};

/**
 * A wa.me link. Without a saved phone the link carries only the text, so
 * WhatsApp asks which chat to send it to instead of messaging a stranger.
 */
export const whatsAppUrl = (
  phone: string | null | undefined,
  message: string,
): string => {
  const digits = whatsAppPhone(phone);
  const text = `text=${encodeURIComponent(message)}`;
  return digits ? `https://wa.me/${digits}?${text}` : `https://wa.me/?${text}`;
};
