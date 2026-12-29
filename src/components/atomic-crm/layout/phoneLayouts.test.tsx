import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import { InvoicesPage } from "../invoices/InvoicesPage";
import { ProjectsSummary } from "../projects/ProjectsSummary";
import { QuotesSummary } from "../quotes/QuotesSummary";
import type { Invoice, Project, Quotation } from "../types";

const PHONE_WIDTH = 360;

const invoice = {
  id: 1,
  invoice_number: "GL-INV-2026-0001",
  tenant_id: 1,
  operating_company: "goldland",
  company_name: "Goldland Contracting L.L.C",
  project_name: "Al Barsha South Fourth Villa Fit-Out",
  client_name: "Muhammad Abdurrahman Al Mazrouei",
  client_company: "Al Futtaim General Trading L.L.C",
  issue_date: "2026-12-01",
  due_date: "2026-12-15",
  currency: "AED",
  status: "partially_paid",
  gross_amount: 11565625,
  retention_amount: 1156562.5,
  net_payable: 10987343.75,
  amount_paid: 5000000,
  balance_due: 5987343.75,
} as Invoice;

describe("phone layouts with real-size content", () => {
  beforeEach(async () => {
    await page.viewport(PHONE_WIDTH, 740);
  });
  afterEach(async () => {
    await page.viewport(1280, 800);
  });

  it("keeps every invoice action on the screen", async () => {
    const screen = await render(
      <StoryWrapper data={{ invoices: [invoice] }}>
        <InvoicesPage />
      </StoryWrapper>,
    );

    for (const name of ["Pay", /^View/, /^Edit GL-INV/, /^Delete GL-INV/]) {
      const action = screen.getByRole("button", { name });
      await expect.element(action).toBeVisible();
      expect(action.element().getBoundingClientRect().right).toBeLessThan(
        PHONE_WIDTH,
      );
    }
  });

  it("fits large invoice totals side by side", async () => {
    const screen = await render(
      <StoryWrapper data={{ invoices: [invoice] }}>
        <InvoicesPage />
      </StoryWrapper>,
    );

    const label = screen.getByText("Total Net Invoiced");
    await expect.element(label).toBeVisible();
    const card = label.element().closest<HTMLElement>("[data-slot=card]")!;
    expect(card.getBoundingClientRect().width).toBeLessThan(PHONE_WIDTH / 2);
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  });

  it("shows eight-digit totals in full", async () => {
    const quotes = [
      { id: 1, status: "draft", total_amount: 24287813 },
      { id: 2, status: "sent", total_amount: 924287813 },
    ] as Quotation[];
    const projects = [
      { id: 1, status: "in_progress", contract_value: 924287813 },
    ] as Project[];

    const screen = await render(
      <div className="px-4">
        <QuotesSummary quotes={quotes} />
        <ProjectsSummary projects={projects} />
      </div>,
    );

    await expect.element(screen.getByText(/24,287,813$/).first()).toBeVisible();
    for (const figure of screen.container.querySelectorAll("dl > div")) {
      expect(figure.scrollWidth).toBeLessThanOrEqual(figure.clientWidth);
    }
    // The number itself stays on one line, so it cannot be misread.
    const total = screen
      .getByText(/924,287,813$/)
      .first()
      .element();
    const digits = document.createRange();
    const text = total.firstChild!;
    digits.setStart(text, text.textContent!.indexOf("924"));
    digits.setEnd(text, text.textContent!.length);
    expect(digits.getClientRects()).toHaveLength(1);
  });
});
