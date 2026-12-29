import type { AuthProvider } from "ra-core";
import { page, userEvent } from "vitest/browser";
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";

import { ModalShell } from "../misc/ModalShell";
import MobileHeader from "./MobileHeader";
import { MobileShell } from "./MobileLayout";

const renderOnPhone = (
  initialEntries: string[],
  options: {
    children?: React.ReactNode;
    authProvider?: Partial<AuthProvider>;
  } = {},
) =>
  render(
    <StoryWrapper
      layout={MobileShell}
      initialEntries={initialEntries}
      authProvider={options.authProvider}
    >
      {options.children ?? <p>Dashboard body</p>}
    </StoryWrapper>,
  );

// The fixed top bar is the page's only <header> landmark.
const topBar = () => page.getByRole("banner");

describe("MobileShell", () => {
  beforeEach(async () => {
    await page.viewport(375, 812);
  });

  it("gives a desktop-only page a header titled after its module, with search", async () => {
    renderOnPhone(["/portals"]);

    await expect.element(topBar().getByText("Portals")).toBeVisible();
    await expect
      .element(topBar().getByRole("button", { name: /search/i }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Go back" }))
      .not.toBeInTheDocument();
  });

  it("opens a pop-up above the bottom menu, so its buttons can be tapped", async () => {
    renderOnPhone(["/"], {
      children: (
        <ModalShell id="test-form" title="New project" onClose={() => {}}>
          <div style={{ height: 1200 }}>Long form</div>
        </ModalShell>
      ),
    });

    await expect.element(page.getByText("Long form")).toBeVisible();
    const menu = page.getByRole("navigation").element();
    const { left, top, width, height } = menu.getBoundingClientRect();
    const covering = document.elementFromPoint(
      left + width / 2,
      top + height / 2,
    );
    expect(menu.contains(covering)).toBe(false);
  });

  it("offers a back button on a detail page", async () => {
    renderOnPhone(["/projects/1/show"]);

    await expect.element(topBar().getByText("Projects")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Go back" }))
      .toBeVisible();
  });

  it("shows a page's own header instead of the default title", async () => {
    renderOnPhone(["/"], {
      children: (
        <>
          <MobileHeader>
            <h1>Custom heading</h1>
          </MobileHeader>
          <p>Dashboard body</p>
        </>
      ),
    });

    await expect
      .element(topBar().getByRole("heading", { name: "Custom heading" }))
      .toBeVisible();
    await expect.element(topBar().getByText("Dashboard")).not.toBeVisible();
  });

  it("offers light, dark and system in the More menu", async () => {
    renderOnPhone(["/"]);
    await userEvent.click(page.getByRole("button", { name: "More" }));
    await userEvent.click(page.getByRole("button", { name: "Toggle theme" }));
    for (const theme of ["Light", "Dark", "System"]) {
      await expect
        .element(page.getByRole("menuitem", { name: theme }))
        .toBeVisible();
    }
  });

  it("lists every module and log out in the More menu", async () => {
    renderOnPhone(["/"]);

    await userEvent.click(page.getByRole("button", { name: "More" }));
    const menu = page.getByRole("dialog");

    for (const module of [
      "My Day",
      "Projects",
      "Quotes",
      "Invoices",
      "Meetings",
      "Performance",
      "Portals",
    ]) {
      await expect
        .element(menu.getByRole("link", { name: module }))
        .toBeVisible();
    }
    // The deals resource is called "Leads" across the app.
    await expect
      .element(menu.getByRole("link", { name: "Leads" }))
      .toHaveAttribute("href", "/deals");
    await expect
      .element(menu.getByRole("link", { name: "Profile" }))
      .toBeVisible();
    await expect
      .element(menu.getByRole("button", { name: "Log out" }))
      .toBeVisible();
  });

  it("hides admin links from someone without those permissions", async () => {
    renderOnPhone(["/"], {
      authProvider: {
        canAccess: async ({ resource }) =>
          resource !== "users" && resource !== "configuration",
      },
    });

    await userEvent.click(page.getByRole("button", { name: "More" }));
    const menu = page.getByRole("dialog");

    await expect
      .element(menu.getByRole("link", { name: "Profile" }))
      .toBeVisible();
    await expect
      .element(menu.getByRole("link", { name: "Users & access" }))
      .not.toBeInTheDocument();
    await expect
      .element(menu.getByRole("link", { name: "Settings" }))
      .not.toBeInTheDocument();
  });

  it("shows admin links to someone allowed to manage users and settings", async () => {
    renderOnPhone(["/"]);

    await userEvent.click(page.getByRole("button", { name: "More" }));
    const menu = page.getByRole("dialog");

    await expect
      .element(menu.getByRole("link", { name: "Users & access" }))
      .toBeVisible();
    await expect
      .element(menu.getByRole("link", { name: "Settings" }))
      .toBeVisible();
  });
});
