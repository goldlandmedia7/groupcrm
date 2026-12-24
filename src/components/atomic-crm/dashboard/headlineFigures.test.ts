import { describe, expect, it } from "vitest";
import type { Project } from "../types";
import { dashboardFigures } from "./headlineFigures";

const now = new Date("2026-12-24T10:00:00");

const project = (overrides: Partial<Project>): Project =>
  ({
    id: 1,
    status: "in_progress",
    target_completion_date: "2027-03-01",
    ...overrides,
  }) as Project;

const empty = { deals: [], quotes: [], invoices: [], projects: [] };

describe("dashboardFigures", () => {
  it("counts open leads and their value, leaving out won, lost, junk and archived", () => {
    const { openLeads } = dashboardFigures(
      {
        ...empty,
        deals: [
          { stage: "NEW", amount: 1000 },
          { stage: "HOT", amount: 2500 },
          { stage: "WON", amount: 9000 },
          { stage: "LOST", amount: 9000 },
          { stage: "JUNK", amount: 9000 },
          { stage: "WARM", amount: 9000, archived_at: "2026-12-01" },
        ],
      },
      now,
    );
    expect(openLeads).toEqual({ count: 2, value: 3500 });
  });

  it("counts quotes sent to clients and flags the ones past their validity", () => {
    const { quotesWaiting } = dashboardFigures(
      {
        ...empty,
        quotes: [
          { status: "sent", total_amount: 10000, valid_until: "2027-01-10" },
          { status: "sent", total_amount: 5000, valid_until: "2026-12-01" },
          { status: "draft", total_amount: 99999, valid_until: "2027-01-10" },
          {
            status: "approved",
            total_amount: 99999,
            valid_until: "2027-01-10",
          },
        ],
      },
      now,
    );
    expect(quotesWaiting).toEqual({ count: 2, value: 15000, expired: 1 });
  });

  it("adds up what is still owed and how much of it is overdue", () => {
    const { outstanding } = dashboardFigures(
      {
        ...empty,
        invoices: [
          { status: "pending", balance_due: 4000, due_date: "2027-01-15" },
          {
            status: "partially_paid",
            balance_due: 1500,
            due_date: "2026-12-10",
          },
          { status: "overdue", balance_due: 800, due_date: "2027-02-01" },
          { status: "paid", balance_due: 0, due_date: "2026-11-01" },
          { status: "pending", balance_due: 0, due_date: "2026-11-01" },
        ],
      },
      now,
    );
    expect(outstanding).toEqual({ count: 3, value: 6300, overdue: 2300 });
  });

  it("counts open projects and those that need attention", () => {
    const { openProjects } = dashboardFigures(
      {
        ...empty,
        projects: [
          project({ id: 1 }),
          project({ id: 2, status: "delayed" }),
          project({ id: 3, status: "on_hold" }),
          project({ id: 4, target_completion_date: "2026-12-01" }),
          project({ id: 5, status: "completed" }),
          project({ id: 6, status: "cancelled" }),
        ],
      },
      now,
    );
    expect(openProjects).toEqual({ count: 4, needsAttention: 3 });
  });

  it("treats missing or invalid amounts as zero", () => {
    const { openLeads } = dashboardFigures(
      {
        ...empty,
        deals: [
          { stage: "NEW", amount: Number.NaN },
          { stage: "NEW", amount: 200 },
        ],
      },
      now,
    );
    expect(openLeads).toEqual({ count: 2, value: 200 });
  });
});
