import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { ProjectAuthorityBadges } from "./ProjectAuthorityBadges";
import { permitState } from "./permitState";

const NOW = new Date("2026-12-21T10:00:00");

describe("permitState", () => {
  it.each([
    ["2026-12-20", "expired"],
    ["2026-12-21", "expiring"],
    ["2027-01-15", "expiring"],
    ["2027-03-01", "valid"],
  ])("reads a permit ending %s as %s", (date, expected) => {
    expect(permitState(date, NOW)).toBe(expected);
  });

  it("has no state without a date", () => {
    expect(permitState(null, NOW)).toBeNull();
  });
});

describe("ProjectAuthorityBadges", () => {
  it("marks the authorities whose completion was received", async () => {
    const screen = await render(
      <ProjectAuthorityBadges
        project={{
          authorities: ["DM", "DCD"],
          completed_authorities: ["DM"],
          permit_expiry_date: null,
        }}
      />,
    );
    await expect.element(screen.getByText("✓ DM")).toBeVisible();
    await expect
      .element(screen.getByText("DCD", { exact: true }))
      .toBeVisible();
  });

  it("renders nothing for a project without authorities or permit", async () => {
    const screen = await render(
      <ProjectAuthorityBadges project={{ authorities: [] }} />,
    );
    expect(screen.container.textContent).toBe("");
  });
});
