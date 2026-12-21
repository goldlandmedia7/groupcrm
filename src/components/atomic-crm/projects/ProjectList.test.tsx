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
});
