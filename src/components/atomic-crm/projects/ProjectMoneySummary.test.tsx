import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import type { Project, ProjectPayments } from "../types";
import { ProjectMoneySummary } from "./ProjectMoneySummary";

const project = { id: 1, tenant_id: 1, contract_value: 100000 } as Project;

const payments = (overrides: Partial<ProjectPayments> = {}) =>
  ({
    id: 1,
    tenant_id: 1,
    contract_amount: 100000,
    advance_paid: 20000,
    invoices_paid: 9000,
    paid: 29000,
    paid_with_vat: 29500,
    balance: 71000,
    payment_due: 10500,
    next_due_date: "2099-01-15",
    ...overrides,
  }) as ProjectPayments;

describe("ProjectMoneySummary", () => {
  it("shows contract, paid, balance and payment due", async () => {
    const screen = await render(
      <ProjectMoneySummary project={project} payments={payments()} />,
    );

    for (const text of [
      "AED 100,000",
      "AED 29,000",
      "AED 71,000",
      "AED 10,500",
      "Advance AED 20,000 + invoices AED 9,000",
    ]) {
      await expect
        .element(screen.getByText(text, { exact: true }))
        .toBeVisible();
    }
  });

  it("shows the contract, paid and balance with 5% VAT", async () => {
    const screen = await render(
      <ProjectMoneySummary project={project} payments={payments()} />,
    );

    for (const text of [
      "+ 5% VAT AED 5,000",
      "AED 105,000 with VAT",
      "AED 29,500 received, with VAT",
      "AED 75,500 with VAT",
    ]) {
      await expect
        .element(screen.getByText(text, { exact: true }))
        .toBeVisible();
    }
  });

  it("says when the payment due is late", async () => {
    const screen = await render(
      <ProjectMoneySummary
        project={project}
        payments={payments({ next_due_date: "2020-01-15" })}
      />,
    );
    await expect.element(screen.getByText(/Overdue since/)).toBeVisible();
  });

  it("shows only the contract amount to people who may not see invoices", async () => {
    const screen = await render(<ProjectMoneySummary project={project} />);
    await expect
      .element(screen.getByText("AED 100,000", { exact: true }))
      .toBeVisible();
    expect(screen.getByText(/^Paid/).query()).toBeNull();
    expect(screen.getByText(/^Balance/).query()).toBeNull();
  });

  it("says the figures are before VAT and shows the money received", async () => {
    const screen = await render(
      <ProjectMoneySummary
        project={{ ...project, contract_value: 9000 } as Project}
        payments={payments({
          contract_amount: 9000,
          advance_paid: 0,
          invoices_paid: 952.38,
          paid: 952.38,
          paid_with_vat: 1000,
          balance: 8047.62,
        })}
      />,
    );

    await expect.element(screen.getByText("Paid (before VAT)")).toBeVisible();
    await expect
      .element(screen.getByText("AED 1,000 received, with VAT"))
      .toBeVisible();
    await expect
      .element(screen.getByText("Balance (before VAT)"))
      .toBeVisible();
  });
});
