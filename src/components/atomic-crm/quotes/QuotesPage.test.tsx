import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Deal, Quotation } from "../types";
import { QuotesPage } from "./QuotesPage";

const quote = (
  id: number,
  status: Quotation["status"],
  client: string,
  dealId: number,
  validUntil: string,
): Quotation =>
  ({
    id,
    tenant_id: 1,
    operating_company: "goldland",
    company_name: "Sample Company LLC",
    trn_number: "100000000000003",
    quote_number: `QT-2026-00${10 + id}`,
    issue_date: "2026-12-01",
    valid_until: validUntil,
    client_name: client,
    client_company: `${client} LLC`,
    deal_id: dealId,
    currency: "AED",
    status,
    line_items: [
      {
        id: "line-1",
        description: "Fit-out works",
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
    created_at: `2026-12-${10 + id}T10:00:00Z`,
  }) as unknown as Quotation;

const data = () => ({
  deals: [
    { id: 7, name: "Villa extension enquiry", tenant_id: 1 },
    { id: 8, name: "Warehouse mezzanine enquiry", tenant_id: 1 },
  ] as unknown as Deal[],
  quotations: [
    quote(1, "draft", "First Client", 7, "2999-01-01"),
    quote(2, "sent", "Second Client", 8, "2000-01-01"),
  ],
});

const rowFor = (
  screen: Awaited<ReturnType<typeof renderPage>>,
  quoteNumber: string,
) => screen.getByRole("row").filter({ hasText: quoteNumber });

/** Waits until the row's text satisfies the check. */
const expectRowText = (
  row: ReturnType<typeof rowFor>,
  check: (text: string) => void,
) =>
  // Generous timeout: the list loads slowly when the whole suite runs at once.
  vi.waitFor(() => check(row.element().textContent ?? ""), { timeout: 5000 });

const renderPage = (canAccess?: (params: { action: string }) => boolean) =>
  render(
    <StoryWrapper
      data={data() as never}
      authProvider={
        canAccess ? { canAccess: async (params) => canAccess(params) } : {}
      }
    >
      <QuotesPage />
    </StoryWrapper>,
  );

const openMenu = async (
  screen: Awaited<ReturnType<typeof renderPage>>,
  quoteNumber: string,
) => {
  await screen
    .getByRole("button", { name: `Actions for ${quoteNumber}` })
    .click();
};

describe("QuotesPage", () => {
  beforeEach(async () => {
    await page.viewport(1280, 900);
  });

  it("lists quotations with their enquiry and flags an expired one", async () => {
    const screen = await renderPage();

    const expiredRow = rowFor(screen, "QT-2026-0012");
    await expectRowText(expiredRow, (text) =>
      expect(text).toContain("Expired"),
    );
    await expectRowText(expiredRow, (text) =>
      expect(text).toContain("Warehouse mezzanine enquiry"),
    );
    await expectRowText(rowFor(screen, "QT-2026-0011"), (text) =>
      expect(text).not.toContain("Expired"),
    );
  });

  it("filters by status and by search", async () => {
    const screen = await renderPage();
    await expect.element(rowFor(screen, "QT-2026-0011")).toBeVisible();

    await screen.getByRole("button", { name: /^Sent/ }).click();
    await expect
      .element(rowFor(screen, "QT-2026-0011"))
      .not.toBeInTheDocument();
    await expect.element(rowFor(screen, "QT-2026-0012")).toBeVisible();

    await screen.getByRole("button", { name: /^All/ }).click();
    await screen.getByLabelText("Search quotations").fill("villa");
    await expect
      .element(rowFor(screen, "QT-2026-0012"))
      .not.toBeInTheDocument();
    await expect.element(rowFor(screen, "QT-2026-0011")).toBeVisible();
  });

  it("marks a quotation as sent from its row menu", async () => {
    const screen = await renderPage();
    const row = rowFor(screen, "QT-2026-0011");
    await expectRowText(row, (text) => expect(text).toContain("Draft"));

    await screen
      .getByRole("button", { name: "Actions for QT-2026-0011" })
      .click();
    await page.getByRole("menuitem", { name: "Mark as sent" }).click();

    await expectRowText(row, (text) => expect(text).toContain("Sent"));
  });

  it("edits a quotation from its row menu", async () => {
    const screen = await renderPage();
    const row = rowFor(screen, "QT-2026-0011");
    await expectRowText(row, (text) => expect(text).toContain("First Client"));

    await openMenu(screen, "QT-2026-0011");
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect
      .element(screen.getByRole("heading", { name: "Edit QT-2026-0011" }))
      .toBeVisible();
    await screen
      .getByPlaceholder("e.g. Eng. Tariq Al-Falasi")
      .fill("Renamed Client");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expectRowText(row, (text) => {
      expect(text).toContain("Renamed Client");
      expect(text).toContain("Draft");
    });
  });

  it("deletes a quotation after asking", async () => {
    const screen = await renderPage();
    await expect.element(rowFor(screen, "QT-2026-0011")).toBeVisible();

    await openMenu(screen, "QT-2026-0011");
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await screen
      .getByRole("button", { name: "Hold to delete quotation" })
      .click({ delay: 1200 });

    await expect
      .element(rowFor(screen, "QT-2026-0011"))
      .not.toBeInTheDocument();
    await expect.element(rowFor(screen, "QT-2026-0012")).toBeVisible();
  });

  it("offers edit and delete only to people allowed to", async () => {
    const screen = await renderPage(
      ({ action }) => action !== "edit" && action !== "delete",
    );

    await openMenu(screen, "QT-2026-0011");
    await expect
      .element(page.getByRole("menuitem", { name: "Mark as sent" }))
      .toBeVisible();
    expect(page.getByRole("menuitem", { name: "Edit" }).query()).toBeNull();
    expect(page.getByRole("menuitem", { name: "Delete" }).query()).toBeNull();
  });
});
