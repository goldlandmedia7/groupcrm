import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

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

describe("ProjectList", () => {
  it("shows imported projects without a due date and finds them by authority", async () => {
    const screen = await render(
      <StoryWrapper data={{ projects: [importedProject] }}>
        <ProjectList />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("No due date")).toBeVisible();
    await expect.element(screen.getByText("✓ DM")).toBeVisible();

    await screen.getByPlaceholder("Search projects, ref, stage...").fill("dcd");
    await expect.element(screen.getByText("Marina office")).toBeVisible();

    await screen.getByPlaceholder("Search projects, ref, stage...").fill("xyz");
    await expect.element(screen.getByText("No projects found")).toBeVisible();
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
    const screen = await render(
      <StoryWrapper data={{ projects: [cancelled, importedProject] }}>
        <ProjectList />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByRole("button", { name: "4. Submitted (1)" }))
      .toBeVisible();
    const cancelledChip = screen.getByRole("button", {
      name: "9. Cancelled (1)",
    });
    await expect.element(cancelledChip).toBeVisible();

    // Newer, but cancelled: shown after the live project.
    const titles = () =>
      Array.from(
        screen.container.querySelectorAll('[data-slot="card-title"]'),
        (title) => title.textContent,
      );
    await expect.element(screen.getByText("Cancelled warehouse")).toBeVisible();
    expect(titles()).toEqual(["Marina office", "Cancelled warehouse"]);

    await screen.getByRole("button", { name: "4. Submitted (1)" }).click();
    await expect
      .element(screen.getByText("Cancelled warehouse"))
      .not.toBeInTheDocument();

    await cancelledChip.click();
    await expect.element(cancelledChip).toHaveAttribute("aria-pressed", "true");
    expect(titles()).toEqual(["Cancelled warehouse"]);
  });
});
