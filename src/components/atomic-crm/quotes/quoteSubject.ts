import type { Identifier } from "ra-core";
import type { Quotation } from "../types";

export interface QuoteSubject {
  /** "Lead" for quotes sent to an enquiry, "Project" for older quotes. */
  label: "Lead" | "Project";
  name: string;
  /** Page of the record, when it can be opened. */
  to?: string;
}

/**
 * What a quotation is for. Quotes go to leads (enquiries): a project only
 * exists once the client has paid the advance on an accepted quote. Quotes
 * made before this change point at a project and keep showing it.
 */
export function quoteSubject(
  quote: Pick<Quotation, "deal_id" | "project_id" | "project_name">,
  leadNames: ReadonlyMap<string, string>,
): QuoteSubject | null {
  if (quote.deal_id != null) {
    return {
      label: "Lead",
      name: leadNames.get(String(quote.deal_id)) ?? `Lead #${quote.deal_id}`,
      to: `/deals/${quote.deal_id}/show`,
    };
  }
  if (quote.project_name) {
    return {
      label: "Project",
      name: quote.project_name,
      to:
        quote.project_id != null
          ? `/projects/${quote.project_id}/show`
          : undefined,
    };
  }
  return null;
}

/** Lead id -> lead name, for showing a quote's lead. */
export const leadNameMap = (
  leads: ReadonlyArray<{ id: Identifier; name: string }>,
): Map<string, string> =>
  new Map(leads.map((lead) => [String(lead.id), lead.name]));

/** The "*Enquiry:* …" line of the WhatsApp message, or nothing. */
export function quoteSubjectLine(
  quote: Pick<Quotation, "deal_id" | "project_id" | "project_name">,
  leadNames: ReadonlyMap<string, string>,
): string {
  const subject = quoteSubject(quote, leadNames);
  if (!subject) return "";
  return `*${subject.label === "Lead" ? "Enquiry" : "Project"}:* ${subject.name}\n`;
}
