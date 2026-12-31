import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { DataProvider } from "ra-core";
import type { Project } from "../types";
import { DeleteProjectDialog } from "./DeleteProjectDialog";
import { EditProjectModal } from "./EditProjectModal";
import { projectEditPatch } from "./projectPayload";
import { projectEditSchema } from "./projectFormSchema";

const project = {
  id: 7,
  tenant_id: 1,
  name: "Marina villa fit-out",
  reference_no: "GL-PRJ-2026-007",
  status: "in_progress",
  current_stage: "New Project",
  progress_percent: 0,
  contract_value: 250000,
  start_date: "2026-12-01",
  target_completion_date: "2027-02-15",
  site_location: "Dubai Marina",
  scope_summary: "Fit-out and DEWA approval",
  milestones: [],
  daily_logs: [{ id: "log-1" }],
  engineer_id: undefined,
  created_at: "2026-12-01T08:00:00Z",
  updated_at: "2026-12-01T08:00:00Z",
} as unknown as Project;

const editValues = {
  name: project.name,
  contractValue: 250000,
  startDate: project.start_date ?? "",
  targetDate: project.target_completion_date ?? "",
  status: project.status,
  leadId: null,
  siteLocation: project.site_location,
  scopeSummary: project.scope_summary,
};

describe("projectEditPatch", () => {
  it("sends only the fields that changed, never logs or milestones", () => {
    const patch = projectEditPatch(project, {
      ...editValues,
      name: "Marina villa fit-out (phase 2)",
      contractValue: 300000,
    });

    expect(patch).toEqual({
      name: "Marina villa fit-out (phase 2)",
      contract_value: 300000,
    });
  });

  it("sends nothing when nothing changed", () => {
    expect(projectEditPatch(project, editValues)).toEqual({});
  });
});

describe("projectEditSchema", () => {
  it("refuses a handover before the start date", () => {
    const result = projectEditSchema.safeParse({
      name: "Villa",
      contractValue: "100",
      startDate: "2027-03-01",
      targetDate: "2027-02-01",
      status: "in_progress",
      leadId: "",
      siteLocation: "",
      scopeSummary: "",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Handover cannot be before the start date",
    );
  });
});

describe("EditProjectModal", () => {
  it("saves the new name, budget and status", async () => {
    const update = vi.fn((_resource: string, params: { data: unknown }) =>
      Promise.resolve({ data: { ...project, ...(params.data as object) } }),
    ) as unknown as DataProvider["update"];
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const screen = await render(
      <StoryWrapper data={{ projects: [project] }} dataProvider={{ update }}>
        <EditProjectModal
          project={project}
          onClose={onClose}
          onSaved={onSaved}
        />
      </StoryWrapper>,
    );

    await screen
      .getByLabelText(/^project name/i)
      .fill("Marina villa (phase 2)");
    await screen.getByLabelText(/contract value/i).fill("320000");
    await screen.getByLabelText(/^status/i).selectOptions("on_hold");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect.element(screen.getByText("Project updated")).toBeVisible();
    expect(update).toHaveBeenCalledWith(
      "projects",
      expect.objectContaining({
        id: 7,
        data: {
          name: "Marina villa (phase 2)",
          contract_value: 320000,
          status: "on_hold",
        },
      }),
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("keeps the form open with the reason when the save is refused", async () => {
    const onClose = vi.fn();
    const screen = await render(
      <StoryWrapper
        data={{ projects: [project] }}
        dataProvider={{
          update: () =>
            Promise.reject(
              new Error("A project cannot be moved to another company"),
            ),
        }}
      >
        <EditProjectModal
          project={project}
          onClose={onClose}
          onSaved={vi.fn()}
        />
      </StoryWrapper>,
    );

    await screen.getByLabelText(/^project name/i).fill("Renamed");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect
      .element(screen.getByText("A project cannot be moved to another company"))
      .toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("DeleteProjectDialog", () => {
  it("offers to mark the project cancelled when invoices or quotations block the delete", async () => {
    const update = vi.fn((_resource: string, params: { data: unknown }) =>
      Promise.resolve({ data: { ...project, ...(params.data as object) } }),
    ) as unknown as DataProvider["update"];
    const onCancelled = vi.fn();
    const screen = await render(
      <StoryWrapper
        data={{ projects: [project] }}
        dataProvider={{
          update,
          delete: () =>
            Promise.reject(
              new Error(
                "This project has 1 invoice(s) and 0 quotation(s), so it cannot be deleted. Mark it as cancelled instead.",
              ),
            ),
        }}
      >
        <DeleteProjectDialog
          project={project}
          onClose={vi.fn()}
          onCancelled={onCancelled}
        />
      </StoryWrapper>,
    );

    await screen
      .getByRole("button", { name: "Hold to delete project" })
      .click({ delay: 1200 });

    await expect.element(screen.getByText(/has 1 invoice\(s\)/)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Hold to delete project" }).query(),
    ).toBeNull();

    await screen.getByRole("button", { name: "Mark as cancelled" }).click();
    await expect
      .element(screen.getByText("Project marked as cancelled"))
      .toBeVisible();
    expect(update).toHaveBeenCalledWith(
      "projects",
      expect.objectContaining({ id: 7, data: { status: "cancelled" } }),
    );
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  it("deletes a project that has no money records", async () => {
    const remove = vi.fn(() =>
      Promise.resolve({ data: project }),
    ) as unknown as DataProvider["delete"];
    const screen = await render(
      <StoryWrapper
        data={{ projects: [project] }}
        dataProvider={{ delete: remove }}
      >
        <DeleteProjectDialog
          project={project}
          onClose={vi.fn()}
          onCancelled={vi.fn()}
        />
      </StoryWrapper>,
    );

    await screen
      .getByRole("button", { name: "Hold to delete project" })
      .click({ delay: 1200 });

    await expect
      .element(screen.getByText("Project GL-PRJ-2026-007 deleted"))
      .toBeVisible();
    expect(remove).toHaveBeenCalledWith(
      "projects",
      expect.objectContaining({ id: 7 }),
    );
  });
});
