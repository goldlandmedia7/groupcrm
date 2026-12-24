import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Quotation } from "../types";
import { QuoteViewModal } from "./QuoteViewModal";
import { DEMO_TERMS } from "./terms/defaultTerms";

// The company's published master terms (no backend in tests).
vi.mock("./terms/quotationTermsApi", () => ({
  // Company 3's terms never arrive, to show printing waits for them.
  fetchPublishedTerms: (tenantId: number) =>
    tenantId === 3
      ? new Promise(() => undefined)
      : Promise.resolve(tenantId === 1 ? DEMO_TERMS : null),
}));

const quoteFor = (company: Quotation["operating_company"]) =>
  ({
    id: 1,
    tenant_id: 1,
    operating_company: company,
    company_name: "Sample Company LLC",
    trn_number: "100000000000003",
    quote_number: "QT-2026-0007",
    issue_date: "2026-12-22",
    valid_until: "2027-01-21",
    client_name: "Sample Client",
    client_company: "Sample Holdings LLC",
    deal_id: 7,
    currency: "AED",
    status: "draft",
    line_items: [
      {
        id: "a",
        description: "Gypsum ceiling",
        unit: "L.S.",
        quantity: 1,
        unit_price: 1000,
        total: 1000,
      },
    ],
    subtotal: 1000,
    vat_rate: 0.05,
    vat_amount: 50,
    total_amount: 1050,
    payment_milestones: [],
  }) as unknown as Quotation;

const renderQuote = (company: Quotation["operating_company"]) =>
  render(
    <StoryWrapper>
      <QuoteViewModal
        isOpen
        onClose={() => undefined}
        quote={quoteFor(company)}
        leadNames={new Map([["7", "Villa extension enquiry"]])}
      />
    </StoryWrapper>,
  );

const printCopy = () =>
  document.body.querySelector<HTMLElement>(":scope > .print-document");

describe("QuoteViewModal letterhead", () => {
  afterEach(() => vi.restoreAllMocks());

  it("puts a Goldland quotation on the Goldland letterhead with the company stamp", async () => {
    const screen = await renderQuote("goldland");

    await expect
      .element(screen.getByRole("img", { name: "Goldland Contracting L.L.C" }))
      .toBeVisible();
    await expect
      .element(
        screen
          .getByRole("img", { name: "Company stamp and authorised signature" })
          .first(),
      )
      .toBeVisible();
    await expect
      .element(screen.getByText("Villa extension enquiry").first())
      .toBeVisible();

    const copy = printCopy();
    expect(copy?.dataset.letterhead).toBe("yes");
    expect(copy?.querySelector("img.print-document-page")).not.toBeNull();
  });

  it("puts an Abbadi Tech quotation on its own letterhead, never Goldland's", async () => {
    const screen = await renderQuote("abbadi");

    await expect
      .element(
        screen.getByRole("img", {
          name: "Abbadi Tech Technical Services L.L.C",
        }),
      )
      .toBeVisible();
    expect(
      screen
        .getByRole("img", { name: "Goldland Contracting L.L.C" })
        .elements(),
    ).toHaveLength(0);
    await expect
      .element(
        screen
          .getByText(
            "For and on behalf of Abbadi Tech Technical Services L.L.C",
          )
          .first(),
      )
      .toBeVisible();
    expect(printCopy()?.dataset.letterhead).toBe("yes");
  });

  it("prints a company without a letterhead on plain paper without a stamp", async () => {
    const screen = await renderQuote("casavera");

    await expect
      .element(screen.getByText("Sample Company LLC").first())
      .toBeVisible();
    expect(
      screen
        .getByRole("img", { name: "Company stamp and authorised signature" })
        .elements(),
    ).toHaveLength(0);
    expect(printCopy()?.dataset.letterhead).toBe("no");
  });

  it("prints the company's general terms on a quotation saved before master terms", async () => {
    const screen = await renderQuote("goldland");

    await expect
      .element(screen.getByText("General terms & conditions").first())
      .toBeVisible();
    // In the printed copy too, after Payment & terms' totals.
    const text = printCopy()?.textContent ?? "";
    expect(text.indexOf("General terms & conditions")).toBeGreaterThan(
      text.indexOf("1,050"),
    );
    expect(text).toContain("The client should pay us all authority payments");
  });

  it("waits for the general terms before the PDF can be printed", async () => {
    const screen = await render(
      <StoryWrapper>
        <QuoteViewModal
          isOpen
          onClose={() => undefined}
          quote={{ ...quoteFor("casavera"), tenant_id: 3 }}
        />
      </StoryWrapper>,
    );
    await expect
      .element(screen.getByRole("button", { name: "Preparing PDF…" }))
      .toBeDisabled();
  });

  it("names the saved PDF after the quotation number", async () => {
    let titleWhilePrinting = "";
    vi.spyOn(window, "print").mockImplementation(() => {
      titleWhilePrinting = document.title;
    });
    const before = document.title;
    const screen = await renderQuote("goldland");

    await screen.getByRole("button", { name: /Print \/ Save PDF/ }).click();

    expect(titleWhilePrinting).toBe("QT-2026-0007");
    expect(document.title).toBe(before);
  });
});
