import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { StoreContextProvider, memoryStore } from "ra-core";
import { CONFIGURATION_STORE_KEY } from "../root/ConfigurationContext";
import { defaultConfiguration } from "../root/defaultConfiguration";
import { AppLogo } from "./AppLogo";
import { BrandLoader } from "./BrandLoader";
import { BrandMark } from "./BrandMark";

const withConfig = (
  ui: React.ReactNode,
  overrides: Partial<typeof defaultConfiguration> = {},
) => (
  <StoreContextProvider
    value={memoryStore({
      [CONFIGURATION_STORE_KEY]: { ...defaultConfiguration, ...overrides },
    })}
  >
    {ui}
  </StoreContextProvider>
);

describe("BrandMark", () => {
  it("reads as one name, not letter by letter", async () => {
    const screen = await render(<BrandMark tagline="Goldland CRM" />);
    await expect
      .element(screen.getByRole("img", { name: "Connect, Goldland CRM" }))
      .toBeVisible();
    // Every letter is drawn, and the shimmer layer carries the same word.
    const word = screen.container.querySelector(".brand-word");
    expect(word?.querySelectorAll(".brand-letter")).toHaveLength(7);
    expect(word?.getAttribute("data-text")).toBe("Connect");
  });

  it("is hidden from screen readers when the link around it is named", async () => {
    const screen = await render(
      <a href="/" aria-label="Connect home">
        <BrandMark decorative />
      </a>,
    );
    await expect
      .element(screen.getByRole("link", { name: "Connect home" }))
      .toBeVisible();
    expect(screen.container.querySelector("[role=img]")).toBeNull();
  });

  it("shows only the monogram where there is no room for the name", async () => {
    const screen = await render(<BrandMark monogramOnly />);
    expect(screen.container.querySelector(".brand-monogram")).not.toBeNull();
    expect(screen.container.querySelector(".brand-word")).toBeNull();
  });
});

describe("AppLogo", () => {
  it("uses the animated mark with the standard logo and title", async () => {
    const screen = await render(withConfig(<AppLogo />));
    await expect
      .element(screen.getByRole("img", { name: "Connect" }))
      .toBeVisible();
    expect(screen.container.querySelector("img")).toBeNull();
  });

  it("keeps a logo an administrator uploaded", async () => {
    const screen = await render(
      withConfig(<AppLogo />, {
        darkModeLogo: "data:image/png;base64,AAAA",
        lightModeLogo: "data:image/png;base64,BBBB",
        title: "Sample Group",
      }),
    );
    expect(screen.container.querySelectorAll("img")).toHaveLength(2);
    expect(screen.container.querySelector(".brand-mark")).toBeNull();
  });

  it("shows a renamed app's own name", async () => {
    const screen = await render(
      withConfig(<AppLogo />, { title: "Sample Group" }),
    );
    await expect
      .element(screen.getByRole("img", { name: "Sample Group" }))
      .toBeVisible();
  });
});

describe("BrandLoader", () => {
  it("announces loading and marks itself for the first-paint splash", async () => {
    const screen = await render(<BrandLoader message="Checking sign-in" />);
    await expect
      .element(screen.getByRole("status").getByText("Checking sign-in"))
      .toBeVisible();
    expect(
      screen.container.querySelector("[data-brand-loader]"),
    ).not.toBeNull();
  });
});
