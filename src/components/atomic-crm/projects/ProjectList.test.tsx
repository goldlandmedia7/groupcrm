import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Project } from "../types";
import { ProjectList } from "./ProjectList";

const importedProject = {
  id: 1,
  tenant_id: 1,
  reference_no: "GLP-02-FEB-2026",
  name: "Marina office",
  site_location: null,
  authorities: ["DM", "DCD"],
  completed_authorities: ["DM"],
  permit_expiry_date: null,
  start_date: null,
  target_completion_date: null,
  status: "in_progress",
  current_stage: "Submitted",
  progress_percent: 50,
  contract_value: 0,
  scope_summary: "",
  milestones: [],
  daily_logs: [],
  noc_documents: [],
  team_members: [],
  created_at: "2026-12-01T00:00:00Z",
} as unknown as Project;

const renderList = (projects: Project[]) =>
  render(
    <StoryWrapper data={{ projects }}>
      <ProjectList />
    </StoryWrapper>,
  );

type Screen = Awaited<ReturnType<typeof renderList>>;

const rowNames = (screen: Screen) =>
  Array.from(
    screen.container.querySelectorAll('[data-testid="project-row"]'),
    (row) => row.querySelector("td span")?.textContent,
  );

describe("ProjectList", () => {
  beforeEach(async () => {
    await page.viewport(1280, 900);
  });

  it("shows a plain header and imported projects without a due date or value", async () => {
    const screen = await renderList([importedProject]);

    await expect
      .element(screen.getByRole("heading", { name: "Projects", level: 1 }))
      .toBeVisible();
    const row = screen.getByRole("row").filter({ hasText: "Marina office" });
    await vi.waitFor(() => {
      const text = row.element().textContent ?? "";
      expect(text).toContain("GLP-02-FEB-2026");
      expect(text).toContain("4. Submitted");
      expect(text).toContain("In progress");
      expect(text).toContain("No due date");
      expect(text).toContain("Not set");
      expect(text).not.toContain("AED 0");
    });
    // One company in view: no company name on the row.
    expect(row.element().textContent).not.toContain("Goldland");
  });

  it("finds projects by authority and offers to clear filters when nothing matches", async () => {
    const screen = await renderList([importedProject]);
    const search = screen.getByRole("searchbox", { name: "Search projects" });

    await search.fill("dcd");
    await vi.waitFor(() => expect(rowNames(screen)).toEqual(["Marina office"]));

    await search.fill("xyz");
    await expect
      .element(screen.getByText("No projects match these filters"))
      .toBeVisible();
    await screen.getByRole("button", { name: "Clear filters" }).click();
    await vi.waitFor(() => expect(rowNames(screen)).toEqual(["Marina office"]));
  });

  it("names the company on each row when several companies are in view", async () => {
    const abbadi = {
      ...importedProject,
      id: 3,
      tenant_id: 2,
      name: "Villa automation",
      reference_no: "ATP-01",
    } as unknown as Project;
    const screen = await renderList([importedProject, abbadi]);

    const row = screen.getByRole("row").filter({ hasText: "Villa automation" });
    await vi.waitFor(() =>
      expect(row.element().textContent).toContain("ATP-01 · Abbadi Tech"),
    );
  });

  it("keeps cancelled projects out of the stages and lists them last, under 9. Cancelled", async () => {
    const cancelled = {
      ...importedProject,
      id: 2,
      name: "Cancelled warehouse",
      status: "cancelled",
      current_stage: "Submitted",
      created_at: "2026-12-05T00:00:00Z",
    } as unknown as Project;
    const screen = await renderList([cancelled, importedProject]);

    await expect
      .element(screen.getByRole("button", { name: "4. Submitted (1)" }))
      .toBeVisible();
    const cancelledChip = screen.getByRole("button", {
      name: "9. Cancelled (1)",
    });
    await expect.element(cancelledChip).toBeVisible();

    // Newer, but cancelled: shown after the live project.
    await vi.waitFor(() =>
      expect(rowNames(screen)).toEqual([
        "Marina office",
        "Cancelled warehouse",
      ]),
    );

    await screen.getByRole("button", { name: "4. Submitted (1)" }).click();
    await vi.waitFor(() => expect(rowNames(screen)).toEqual(["Marina office"]));

    await cancelledChip.click();
    await expect.element(cancelledChip).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() =>
      expect(rowNames(screen)).toEqual(["Cancelled warehouse"]),
    );
  });
});
