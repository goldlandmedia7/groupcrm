import { beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { PortalsPage } from "./PortalsPage";

const ZOHO = "https://mail.zoho.com/";

describe("PortalsPage company email", () => {
  beforeEach(() => {
    localStorage.removeItem("groupcrm-custom-portals");
    localStorage.removeItem("groupcrm-portal-favorites");
  });

  it("opens Zoho Mail in a new tab from the page header", async () => {
    const screen = await render(<PortalsPage />);

    const link = screen.getByRole("link", { name: /open company email/i });
    await expect.element(link).toHaveAttribute("href", ZOHO);
    await expect.element(link).toHaveAttribute("target", "_blank");
    await expect.element(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("lists Zoho Mail under Email & workspace without a submission checklist", async () => {
    const screen = await render(<PortalsPage />);

    await screen
      .getByRole("button", { name: /email & workspace \(1\)/i })
      .click();

    await expect
      .element(
        screen.getByRole("heading", { name: "Zoho Mail (Company Email)" }),
      )
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: /dubai municipality/i }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: /submission checklist/i }))
      .not.toBeInTheDocument();
  });

  it("still finds the authority portals and their checklists", async () => {
    const screen = await render(<PortalsPage />);

    await screen.getByPlaceholder(/search by authority/i).fill("DEWA");

    await expect
      .element(screen.getByRole("heading", { name: /dubai electricity/i }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: /submission checklist/i }))
      .toBeVisible();
  });
});
