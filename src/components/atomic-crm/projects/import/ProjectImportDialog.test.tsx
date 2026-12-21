import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Project } from "../../types";
import { ProjectImportDialog } from "./ProjectImportDialog";

const existingProject = {
  id: 1,
  tenant_id: 1,
  reference_no: "GLP-01-JAN-2025",
  name: "Villa fit-out",
  site_location: "Old location",
  authorities: ["DM"],
  completed_authorities: [],
  permit_expiry_date: null,
  start_date: "2025-01-01",
  target_completion_date: null,
  status: "in_progress",
  current_stage: "New Project",
  progress_percent: 10,
  contract_value: 0,
  scope_summary: "",
  milestones: [],
  daily_logs: [],
  noc_documents: [],
  team_members: [],
} as unknown as Project;

const SHEET = [
  "GOLDLAND PROJECTS SHEET",
  "NO,PROJECT NAME,LOCATION,AUTHORITIES,PERMIT EXPIRY DATE,COMPLETION,GENERAL NOTE",
  "GLP-01-JAN-2025,Villa fit-out,Palm Jumeirah,DM,,DONE,COMPLETED",
  "GLP-02-FEB-2026,Marina office,Dubai Marina,DCD,31-Aug-26,,Submitted to DCD",
  "GLP-54-MAR-2025,(CLIENT TBC),,,,,",
].join("\n");

const sheetFile = () => new File([SHEET], "projects.csv", { type: "text/csv" });

describe("ProjectImportDialog", () => {
  it("previews the sheet, imports it, and a second import changes nothing", async () => {
    const onImported = vi.fn();
    const screen = await render(
      <StoryWrapper data={{ projects: [existingProject] }}>
        <ProjectImportDialog
          isOpen
          onClose={() => {}}
          onImported={onImported}
          defaultTenantId={1}
        />
      </StoryWrapper>,
    );

    await screen.getByLabelText("Sheet (CSV)").upload(sheetFile());

    await expect.element(screen.getByText("New projects")).toBeVisible();
    await expect
      .element(screen.getByText("Placeholder rows left out (1)"))
      .toBeVisible();
    await screen.getByRole("button", { name: "Import 2 projects" }).click();

    await expect
      .element(screen.getByText("Every project was saved."))
      .toBeVisible();
    expect(onImported).toHaveBeenCalledTimes(1);

    await screen.getByRole("button", { name: "Close" }).click();
    await screen.getByLabelText("Sheet (CSV)").upload(sheetFile());

    await expect
      .element(screen.getByRole("button", { name: "Nothing to import" }))
      .toBeDisabled();
  });

  it("lists the rows the CRM refused with a readable reason", async () => {
    const screen = await render(
      <StoryWrapper
        data={{ projects: [] }}
        dataProvider={{
          create: () =>
            Promise.reject(
              new Error(
                'new row violates row-level security policy for table "projects"',
              ),
            ),
        }}
      >
        <ProjectImportDialog isOpen onClose={() => {}} defaultTenantId={1} />
      </StoryWrapper>,
    );

    await screen.getByLabelText("Sheet (CSV)").upload(sheetFile());
    await screen.getByRole("button", { name: "Import 2 projects" }).click();

    await expect
      .element(screen.getByText("Rows the CRM refused (2)"))
      .toBeVisible();
    await expect
      .element(
        screen.getByText(
          "Line 3 · GLP-01-JAN-2025: You do not have permission to add or edit projects in this company.",
        ),
      )
      .toBeVisible();
  });

  it("explains which columns are missing", async () => {
    const screen = await render(
      <StoryWrapper data={{ projects: [] }}>
        <ProjectImportDialog isOpen onClose={() => {}} defaultTenantId={1} />
      </StoryWrapper>,
    );

    await screen
      .getByLabelText("Sheet (CSV)")
      .upload(
        new File(["Client,City\nA,Dubai"], "x.csv", { type: "text/csv" }),
      );

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "The sheet has no NO (reference) or PROJECT NAME column, so nothing can be imported. Check the header row.",
      );
  });
});
