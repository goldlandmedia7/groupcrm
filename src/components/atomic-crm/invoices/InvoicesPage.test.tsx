import { beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Invoice } from "../types";
import { InvoicesPage } from "./InvoicesPage";

const base = {
  tenant_id: 1,
  operating_company: "goldland",
  company_name: "Goldland Contracting LLC",
  trn_number: "100000000000003",
  client_trn: "100234567800003",
  client_name: "Sam Client",
  client_company: "Sample Holdings LLC",
  issue_date: "2026-12-01",
  due_date: "2027-01-15",
  currency: "AED",
  gross_amount: 1000,
  vat_rate: 0.05,
  vat_amount: 50,
  retention_rate: 0,
  retention_amount: 0,
  net_payable: 1050,
};

const proforma = {
  ...base,
  id: 1,
  document_type: "proforma",
  invoice_number: "GL-PI-2026-002",
  proforma_number: "GL-PI-2026-002",
  status: "pending",
  amount_paid: 0,
  balance_due: 1050,
} as Invoice;

const taxInvoice = {
  ...base,
  id: 2,
  document_type: "tax",
  invoice_number: "GL-INV-2026-001",
  proforma_number: "GL-PI-2026-001",
  tax_invoice_date: "2026-12-20",
  payment_date: "2026-12-19",
  status: "paid",
  amount_paid: 1050,
  balance_due: 0,
} as Invoice;

const renderPage = (canAccess?: (params: { action: string }) => boolean) =>
  render(
    <StoryWrapper
      data={{ invoices: [proforma, taxInvoice] }}
      authProvider={
        canAccess ? { canAccess: async (params) => canAccess(params) } : {}
      }
    >
      <InvoicesPage />
    </StoryWrapper>,
  );

describe("InvoicesPage", () => {
  beforeEach(async () => {
    await page.viewport(1280, 900);
  });

  it("prints an unpaid invoice as a proforma with the client's TRN", async () => {
    const screen = await renderPage();
    await screen.getByRole("button", { name: "Proforma", exact: true }).click();
    await expect
      .element(screen.getByText("GL-INV-2026-001"))
      .not.toBeInTheDocument();

    await screen.getByRole("button", { name: /^View/ }).click();

    await expect
      .element(
        screen.getByRole("heading", { name: "Proforma invoice" }).first(),
      )
      .toBeVisible();
    await expect
      .element(screen.getByText("TRN: 100234567800003").first())
      .toBeVisible();
    await expect
      .element(
        screen.getByText(/request for payment, not a tax invoice/).first(),
      )
      .toBeVisible();
  });

  it("prints a paid invoice as a tax invoice that names its proforma", async () => {
    const screen = await renderPage();
    await screen
      .getByRole("button", { name: "Tax invoice", exact: true })
      .click();
    await screen.getByRole("button", { name: /^View/ }).click();

    await expect
      .element(screen.getByRole("heading", { name: "Tax invoice" }).first())
      .toBeVisible();
    await expect
      .element(screen.getByText("Proforma ref").first())
      .toBeVisible();
    await expect
      .element(screen.getByText("GL-PI-2026-001").first())
      .toBeVisible();
    await expect.element(screen.getByText("2026-12-20").first()).toBeVisible();
    expect(screen.getByText(/request for payment/).query()).toBeNull();
  });

  it("offers Delete on every invoice, proforma and tax", async () => {
    const screen = await renderPage();

    await expect
      .element(screen.getByRole("button", { name: "Delete GL-PI-2026-002" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Delete GL-INV-2026-001" }))
      .toBeVisible();
  });

  it("deletes an invoice after asking", async () => {
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Delete GL-PI-2026-002" }).click();
    await expect
      .element(screen.getByText("Delete proforma invoice?"))
      .toBeVisible();
    await screen
      .getByRole("button", { name: "Hold to delete invoice" })
      .click({ delay: 1200 });

    await expect
      .element(screen.getByRole("button", { name: "Edit GL-PI-2026-002" }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: "Edit GL-INV-2026-001" }))
      .toBeVisible();
  });

  it("offers Delete only to people allowed to delete invoices", async () => {
    const screen = await renderPage(({ action }) => action !== "delete");

    await expect
      .element(screen.getByRole("button", { name: "Edit GL-PI-2026-002" }))
      .toBeVisible();
    expect(screen.getByRole("button", { name: /^Delete/ }).query()).toBeNull();
  });

  it("offers both a proforma and a tax invoice", async () => {
    const screen = await renderPage();

    await screen.getByRole("button", { name: "New tax invoice" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Create tax invoice" }))
      .toBeVisible();
    await screen.getByRole("button", { name: "Close" }).click();

    await screen.getByRole("button", { name: "New proforma invoice" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Create proforma invoice" }))
      .toBeVisible();
  });
});
