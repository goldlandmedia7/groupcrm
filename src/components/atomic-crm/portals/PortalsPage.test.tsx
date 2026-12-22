import { beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { PortalsPage } from "./PortalsPage";
import {
  CUSTOM_PORTALS_STORAGE_KEY,
  FAVORITES_STORAGE_KEY,
} from "./portalStorage";

const ZOHO = "https://mail.zoho.com/";

beforeEach(() => {
  localStorage.removeItem(CUSTOM_PORTALS_STORAGE_KEY);
  localStorage.removeItem(FAVORITES_STORAGE_KEY);
});

describe("PortalsPage company email", () => {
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
    const checklist = screen.getByRole("button", {
      name: /submission checklist/i,
    });
    await expect.element(checklist).toHaveAttribute("aria-expanded", "false");
    await checklist.click();
    await expect.element(checklist).toHaveAttribute("aria-expanded", "true");
    await expect
      .element(screen.getByRole("heading", { name: "Required documents" }))
      .toBeVisible();
  });
});

describe("PortalsPage filters", () => {
  it("shows an empty state that clears the filters", async () => {
    const screen = await render(<PortalsPage />);

    await screen.getByRole("searchbox").fill("no such authority");
    await expect
      .element(screen.getByRole("heading", { name: "No portals found" }))
      .toBeVisible();

    await screen.getByRole("button", { name: "Clear filters" }).click();
    await expect.element(screen.getByRole("searchbox")).toHaveValue("");
    await expect
      .element(screen.getByRole("heading", { name: /dubai municipality/i }))
      .toBeVisible();
  });

  it("pins a portal to the top and saves the pin on this device", async () => {
    const screen = await render(<PortalsPage />);

    await screen
      .getByRole("button", {
        name: "Pin Emaar Properties Developer Alteration Portal",
      })
      .click();

    await expect
      .element(
        screen.getByRole("button", {
          name: "Unpin Emaar Properties Developer Alteration Portal",
        }),
      )
      .toHaveAttribute("aria-pressed", "true");
    expect(
      JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) ?? "[]"),
    ).toContain("emaar");
  });

  it("skips a saved portal without a safe link instead of crashing", async () => {
    localStorage.setItem(
      CUSTOM_PORTALS_STORAGE_KEY,
      JSON.stringify([
        { id: "custom_bad", name: "Bad link", url: "javascript:alert(1)" },
        { id: "custom_ok", name: "Team intranet", url: "https://example.com" },
      ]),
    );

    const screen = await render(<PortalsPage />);

    await expect
      .element(screen.getByRole("heading", { name: "Team intranet" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "Bad link" }))
      .not.toBeInTheDocument();
  });
});

describe("AddPortalModal", () => {
  it("shows what is missing and saves nothing on an empty submit", async () => {
    const screen = await render(<PortalsPage />);

    await screen.getByRole("button", { name: "Add portal" }).first().click();
    await screen.getByRole("button", { name: "Save portal" }).click();

    await expect
      .element(screen.getByText("Portal name is required"))
      .toBeVisible();
    await expect
      .element(screen.getByText("Portal link is required"))
      .toBeVisible();
    expect(localStorage.getItem(CUSTOM_PORTALS_STORAGE_KEY)).toBeNull();
  });

  it("adds a portal with a short toll-free hotline and saves it on this device", async () => {
    const screen = await render(<PortalsPage />);

    await screen.getByRole("button", { name: "Add portal" }).first().click();
    await screen.getByLabelText(/portal name/i).fill("Sharjah Municipality");
    await screen.getByLabelText(/short name/i).fill("shjm");
    await screen.getByLabelText(/portal link/i).fill("https://shjmun.gov.ae");
    await screen.getByLabelText(/hotline/i).fill("993");
    await screen.getByRole("button", { name: "Save portal" }).click();

    await expect
      .element(screen.getByRole("heading", { name: "Sharjah Municipality" }))
      .toBeVisible();
    await expect.element(screen.getByText("SHJM")).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "993" }))
      .toHaveAttribute("href", "tel:993");
    const saved = JSON.parse(
      localStorage.getItem(CUSTOM_PORTALS_STORAGE_KEY) ?? "[]",
    );
    expect(saved).toEqual([
      expect.objectContaining({
        name: "Sharjah Municipality",
        acronym: "SHJM",
        url: "https://shjmun.gov.ae",
        contact_hotline: "993",
      }),
    ]);
  });
});
