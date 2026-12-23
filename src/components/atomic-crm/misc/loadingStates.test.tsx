import { beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import { InvoicesPage } from "../invoices/InvoicesPage";
import { QuotesPage } from "../quotes/QuotesPage";

// A server that has not answered yet.
const neverAnswers = {
  getList: () => new Promise<never>(() => undefined),
};

const renderLoading = (element: React.ReactNode) =>
  render(
    <StoryWrapper dataProvider={neverAnswers as never}>{element}</StoryWrapper>,
  );

describe("pages while their data loads", () => {
  beforeEach(async () => {
    await page.viewport(1280, 900);
  });

  it("invoices show placeholders, not 'no invoices' or zero totals", async () => {
    const screen = await renderLoading(<InvoicesPage />);

    await expect
      .element(screen.getByRole("status", { name: "Loading invoices" }))
      .toBeInTheDocument();
    expect(screen.getByText("No tax invoices found.").query()).toBeNull();
    expect(screen.getByText("AED 0").query()).toBeNull();
  });

  it("quotations show placeholders, not zero figures", async () => {
    const screen = await renderLoading(<QuotesPage />);

    await expect
      .element(screen.getByRole("status", { name: "Loading quotations" }))
      .toBeInTheDocument();
    expect(screen.getByText("No quotations yet").query()).toBeNull();
    expect(screen.getByText("Awaiting client").query()).toBeNull();
  });
});
