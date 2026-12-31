import type { Invoice } from "../types";

/**
 * A proforma asks for payment. The server turns it into the tax invoice, with
 * its own number, once it is paid in full. Invoices saved before proformas
 * existed carry no type: they were issued as tax invoices.
 */
export const isProforma = (invoice: Pick<Invoice, "document_type">): boolean =>
  invoice.document_type === "proforma";

export const invoiceTitle = (
  invoice: Pick<Invoice, "document_type">,
): string => (isProforma(invoice) ? "Proforma invoice" : "Tax invoice");
