import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import type { Quotation } from "../types";
import { QuoteDocument } from "./QuoteDocument";
import { DEMO_TERMS } from "./terms/defaultTerms";

const base = {
  id: 1,
  tenant_id: 1,
  operating_company: "goldland",
  company_name: "Sample Company LLC",
  trn_number: "",
  quote_number: "QT-2026-0412",
  issue_date: "2026-11-27",
  valid_until: "2026-12-27",
  client_name: "Mr Sample",
  client_company: "Mr Sample",
  currency: "AED",
  status: "draft",
  line_items: [
    {
      id: "a",
      description: "Service charge for the above-mentioned scope",
      unit: "L.S.",
      quantity: 1,
      unit_price: 35500,
      total: 35500,
    },
  ],
  subtotal: 35500,
  vat_rate: 0.05,
  vat_amount: 1775,
  total_amount: 37275,
  payment_milestones: [
    {
      id: "m1",
      percentage: 50,
      description: "Advance upon order",
      amount: 18637.5,
    },
    {
      id: "m2",
      percentage: 50,
      description: "Balance upon authority approval",
      amount: 18637.5,
    },
  ],
} as unknown as Quotation;

const textOf = (container: HTMLElement) => container.textContent ?? "";

describe("QuoteDocument", () => {
  it("lays out a quotation like the Goldland reference, with its frozen terms", async () => {
    const screen = await render(
      <QuoteDocument
        quote={{
          ...base,
          project_name: "Authority approvals for proposed mezzanine floor",
          project_location: "Dubai",
          scope_title: "Statutory approvals & permits",
          scope_items: [
            { id: "s1", text: "Obtain DCD permit" },
            {
              id: "s2",
              text: "Obtain DEWA approval",
              note: "Load change only",
            },
          ],
          exclusion_items: [{ id: "e1", text: "Legal translation fees" }],
          notes: "Balance is not due on completion.",
          terms_snapshot: { ...DEMO_TERMS, signatory_name: "Sample Signer" },
        }}
        letterhead={null}
        leadNames={new Map()}
      />,
    );

    const text = textOf(screen.container);
    const order = [
      "Work quotation",
      "As per your requirement",
      "Scope of works – Statutory approvals & permits",
      "Obtain DCD permit",
      "Exclusions",
      "Legal translation fees",
      "Payment & terms",
      "37,275",
      "50% Advance upon order",
      "Balance is not due on completion.",
      "General terms & conditions",
      "a) The appointed fire contractor",
      "Our quotation is as per your requirement",
      "Sincerely,",
      "Sample Signer · Manager",
    ];
    const positions = order.map((part) => text.indexOf(part));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    await expect.element(screen.getByText("Location: Dubai")).toBeVisible();
    await expect.element(screen.getByText("Load change only")).toBeVisible();
    // Nine clauses.
    expect(
      screen.container.querySelectorAll("#quote-general-terms + p + ul > li"),
    ).toHaveLength(9);
  });

  it("keeps an older quotation as it was: free-text terms, no master terms", async () => {
    const screen = await render(
      <QuoteDocument
        quote={{ ...base, notes: "Prices in AED." }}
        letterhead={null}
        leadNames={new Map()}
      />,
    );
    await expect
      .element(screen.getByText("Terms and conditions"))
      .toBeVisible();
    await expect.element(screen.getByText("Prices in AED.")).toBeVisible();
    expect(textOf(screen.container)).not.toContain(
      "General terms & conditions",
    );
    expect(textOf(screen.container)).toContain("Quotation");
  });

  it("adds the company's general terms to an older quotation, after its own terms", async () => {
    const screen = await render(
      <QuoteDocument
        quote={{ ...base, notes: "Prices in AED." }}
        letterhead={null}
        leadNames={new Map()}
        generalTerms={DEMO_TERMS}
      />,
    );
    const text = textOf(screen.container);
    const order = [
      "Work quotation",
      "Payment & terms",
      "37,275",
      "Terms and conditions",
      "Prices in AED.",
      "General terms & conditions",
      "a) The appointed fire contractor",
      "The client should pay us all authority payments on time.",
    ];
    const positions = order.map((part) => text.indexOf(part));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // The quotation's own wording is unchanged: no introduction or closing added.
    expect(text).not.toContain("As per your requirement");
  });
});
