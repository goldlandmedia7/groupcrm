import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext, type AuthProvider } from "ra-core";
import { DashboardHero } from "./DashboardHero";
import { greetingFor } from "./greeting";

const authProvider: AuthProvider = {
  login: () => Promise.resolve(),
  logout: () => Promise.resolve(),
  checkAuth: () => Promise.resolve(),
  checkError: () => Promise.resolve(),
  getPermissions: () => Promise.resolve(),
  getIdentity: () => Promise.resolve({ id: 1, fullName: "Sample Person" }),
};

describe("DashboardHero", () => {
  it("greets the signed-in person by first name, with quick links", async () => {
    const screen = await render(
      <CoreAdminContext authProvider={authProvider}>
        <DashboardHero now={new Date("2026-12-24T05:00:00Z")} />
      </CoreAdminContext>,
    );
    // 05:00 UTC is 09:00 in Dubai.
    await expect
      .element(screen.getByRole("heading", { name: "Good morning, Sample" }))
      .toBeVisible();
    await expect
      .element(screen.getByText("Thursday, 24 December 2026 · Dubai"))
      .toBeVisible();
    const links = screen.getByRole("navigation", { name: "Quick links" });
    await expect
      .element(links.getByRole("link", { name: "Quotes" }))
      .toHaveAttribute("href", "#/quotes");
  });

  it("uses Dubai time for the greeting", () => {
    expect(greetingFor(new Date("2026-12-24T09:30:00Z"))).toBe(
      "Good afternoon",
    );
    expect(greetingFor(new Date("2026-12-24T14:00:00Z"))).toBe("Good evening");
  });
});
