import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { DataProvider } from "ra-core";
import type { Project } from "../types";
import { EditProjectModal } from "./EditProjectModal";
import { contractValueField } from "./projectFormSchema";

/** What most projects on QA look like after the sheet import. */
const importedProject = {
  id: 12,
  tenant_id: 1,
  name: "Jumeirah villa extension",
  reference_no: "GLP-12-JAN-2026",
  status: "in_progress",
  current_stage: "Submitted",
  progress_percent: 50,
  contract_value: 0,
  start_date: "2026-01-12",
  target_completion_date: null,
  site_location: "Jumeirah 2",
  scope_summary: "",
  milestones: [],
  daily_logs: [],
  engineer_id: null,
  created_at: "2026-12-01T08:00:00Z",
  updated_at: "2026-12-01T08:00:00Z",
} as unknown as Project;

const renderModal = (update: DataProvider["update"]) =>
  render(
    <StoryWrapper
      data={{ projects: [importedProject] }}
      dataProvider={{ update }}
    >
      <EditProjectModal
        project={importedProject}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </StoryWrapper>,
  );

const fakeUpdate = () =>
  vi.fn((_resource: string, params: { data: unknown }) =>
    Promise.resolve({
      data: { ...importedProject, ...(params.data as object) },
    }),
  );

describe("contractValueField", () => {
  it.each([
    ["1,500,000", 1500000],
    ["1 500 000.50", 1500000.5],
    ["", 0],
  ])("reads %s as %d", (input, expected) => {
    expect(contractValueField.parse(input)).toBe(expected);
  });

  it.each(["abc", "-5", "1.234", "12e5"])("refuses %s", (input) => {
    expect(contractValueField.safeParse(input).success).toBe(false);
  });
});

describe("Editing an imported project", () => {
  it("saves a budget typed with commas on a project that has no handover date", async () => {
    const update = fakeUpdate();
    const screen = await renderModal(
      update as unknown as DataProvider["update"],
    );

    const budget = screen.getByLabelText(/contract value/i);
    await expect.element(budget).toHaveValue("");
    await budget.fill("1,500,000");
    await expect.element(screen.getByText("AED 1,500,000")).toBeVisible();
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect.element(screen.getByText("Project updated")).toBeVisible();
    expect(update).toHaveBeenCalledWith(
      "projects",
      expect.objectContaining({
        id: 12,
        data: { contract_value: 1500000 },
      }),
    );
  });

  it("explains a budget it cannot read and saves nothing", async () => {
    const update = fakeUpdate();
    const screen = await renderModal(
      update as unknown as DataProvider["update"],
    );

    await screen.getByLabelText(/contract value/i).fill("15 lakh");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect
      .element(
        screen.getByText("Enter the amount in AED, for example 1,500,000"),
      )
      .toBeVisible();
    expect(update).not.toHaveBeenCalled();
  });

  it("corrects a reference number that was typed wrongly", async () => {
    const update = fakeUpdate();
    const screen = await renderModal(
      update as unknown as DataProvider["update"],
    );

    const reference = screen.getByLabelText("Reference number");
    await expect.element(reference).toHaveValue("GLP-12-JAN-2026");
    await reference.fill(" GLP-06-JAN-2026 ");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect.element(screen.getByText("Project updated")).toBeVisible();
    expect(update).toHaveBeenCalledWith(
      "projects",
      expect.objectContaining({
        id: 12,
        data: { reference_no: "GLP-06-JAN-2026" },
      }),
    );
  });

  it("keeps the reference number when the field is cleared", async () => {
    const update = fakeUpdate();
    const screen = await renderModal(
      update as unknown as DataProvider["update"],
    );

    await screen.getByLabelText("Reference number").fill("");
    await screen.getByLabelText(/site location/i).fill("Jumeirah 3");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect.element(screen.getByText("Project updated")).toBeVisible();
    expect(update).toHaveBeenCalledWith(
      "projects",
      expect.objectContaining({ data: { site_location: "Jumeirah 3" } }),
    );
  });

  it("refuses a reference number with markup and saves nothing", async () => {
    const update = fakeUpdate();
    const screen = await renderModal(
      update as unknown as DataProvider["update"],
    );

    await screen.getByLabelText("Reference number").fill("<script>");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect
      .element(
        screen.getByText(
          "Use letters, numbers, spaces, dashes, dots or slashes",
        ),
      )
      .toBeVisible();
    expect(update).not.toHaveBeenCalled();
  });

  it("clears the start date instead of keeping the old one", async () => {
    const update = fakeUpdate();
    const screen = await renderModal(
      update as unknown as DataProvider["update"],
    );

    await screen.getByLabelText(/start date/i).fill("");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect.element(screen.getByText("Project updated")).toBeVisible();
    expect(update).toHaveBeenCalledWith(
      "projects",
      expect.objectContaining({ data: { start_date: null } }),
    );
  });
});
