import type { Deal, Invoice, Project, Quotation } from "../types";
import { isOpenProject } from "../projects/projectFocus";
import { isProjectOverdue } from "../projects/projectStatus";

/** Lead stages that are finished: no longer part of the open pipeline. */
export const CLOSED_LEAD_STAGES = new Set(["WON", "LOST", "JUNK"]);

export interface CountAndValue {
  count: number;
  value: number;
}

export interface DashboardFigures {
  openLeads: CountAndValue;
  quotesWaiting: CountAndValue & { expired: number };
  outstanding: CountAndValue & { overdue: number };
  openProjects: { count: number; needsAttention: number };
}

const localDay = (now: Date) =>
  [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");

const amount = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

/** The four headline figures, from the records the user can see. */
export function dashboardFigures(
  {
    deals,
    quotes,
    invoices,
    projects,
  }: {
    deals: readonly Pick<Deal, "stage" | "amount" | "archived_at">[];
    quotes: readonly Pick<
      Quotation,
      "status" | "total_amount" | "valid_until"
    >[];
    invoices: readonly Pick<Invoice, "status" | "balance_due" | "due_date">[];
    projects: readonly Project[];
  },
  now: Date = new Date(),
): DashboardFigures {
  const today = localDay(now);

  const open = deals.filter(
    (deal) => !deal.archived_at && !CLOSED_LEAD_STAGES.has(deal.stage),
  );

  const sent = quotes.filter((quote) => quote.status === "sent");

  const unpaid = invoices.filter(
    (invoice) => invoice.status !== "paid" && amount(invoice.balance_due) > 0,
  );
  const overdue = unpaid
    .filter(
      (invoice) =>
        invoice.status === "overdue" ||
        (!!invoice.due_date && invoice.due_date.slice(0, 10) < today),
    )
    .reduce((sum, invoice) => sum + amount(invoice.balance_due), 0);

  const openProjects = projects.filter(isOpenProject);

  return {
    openLeads: {
      count: open.length,
      value: open.reduce((sum, deal) => sum + amount(deal.amount), 0),
    },
    quotesWaiting: {
      count: sent.length,
      value: sent.reduce((sum, quote) => sum + amount(quote.total_amount), 0),
      expired: sent.filter(
        (quote) =>
          !!quote.valid_until && quote.valid_until.slice(0, 10) < today,
      ).length,
    },
    outstanding: {
      count: unpaid.length,
      value: unpaid.reduce(
        (sum, invoice) => sum + amount(invoice.balance_due),
        0,
      ),
      overdue,
    },
    openProjects: {
      count: openProjects.length,
      needsAttention: openProjects.filter(
        (project) =>
          project.status === "delayed" ||
          project.status === "on_hold" ||
          isProjectOverdue(project, now),
      ).length,
    },
  };
}
