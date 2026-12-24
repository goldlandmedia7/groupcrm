import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Project } from "../types";
import { AddProjectModal } from "./AddProjectModal";

const year = new Date().getFullYear();

const existingProject = {
  id: 1,
  tenant_id: 1,
  name: "Existing tower",
  reference_no: `GL-PRJ-${year}-004`,
} as unknown as Project;

const fillRequiredFields = async (
  screen: Awaited<ReturnType<typeof render>>,
) => {
  await screen
    .getByPlaceholder("e.g. Business Bay Office Fit-Out & DEWA Approval")
    .fill("Marina villa fit-out");
  await screen.getByLabelText("Contract Value (AED)").fill("250,000");
};

describe("AddProjectModal", () => {
  it("creates the project with the next reference number for the company", async () => {
    const onCreated = vi.fn();
    const onClose = vi.fn();
    const screen = await render(
      <StoryWrapper data={{ projects: [existingProject] }}>
        <AddProjectModal isOpen onClose={onClose} onCreated={onCreated} />
      </StoryWrapper>,
    );

    await fillRequiredFields(screen);
    await screen.getByRole("button", { name: "Create Project" }).click();

    await expect
      .element(screen.getByText(`Project GL-PRJ-${year}-005 created`))
      .toBeVisible();
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps a reference number typed in by hand", async () => {
    const screen = await render(
      <StoryWrapper data={{ projects: [existingProject] }}>
        <AddProjectModal isOpen onClose={vi.fn()} />
      </StoryWrapper>,
    );

    await fillRequiredFields(screen);
    await screen.getByLabelText("Reference Number").fill(" GLP-04-JAN-2026 ");
    await screen.getByRole("button", { name: "Create Project" }).click();

    await expect
      .element(screen.getByText("Project GLP-04-JAN-2026 created"))
      .toBeVisible();
  });

  it("refuses a reference number with characters it cannot have", async () => {
    const onClose = vi.fn();
    const screen = await render(
      <StoryWrapper>
        <AddProjectModal isOpen onClose={onClose} />
      </StoryWrapper>,
    );

    await fillRequiredFields(screen);
    await screen.getByLabelText("Reference Number").fill("<b>GLP</b>");
    await screen.getByRole("button", { name: "Create Project" }).click();

    await expect
      .element(
        screen.getByText(
          "Use letters, numbers, spaces, dashes, dots or slashes",
        ),
      )
      .toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("tells the user when the project could not be saved and keeps the form open", async () => {
    const onClose = vi.fn();
    const screen = await render(
      <StoryWrapper
        dataProvider={{
          create: () => Promise.reject(new Error("You do not have permission")),
        }}
      >
        <AddProjectModal isOpen onClose={onClose} />
      </StoryWrapper>,
    );

    await fillRequiredFields(screen);
    await screen.getByRole("button", { name: "Create Project" }).click();

    await expect
      .element(
        screen.getByText(
          "Failed to create project: You do not have permission",
        ),
      )
      .toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("is a labelled dialog whose fields fit a 375px phone", async () => {
    await page.viewport(375, 812);
    const screen = await render(
      <StoryWrapper>
        <AddProjectModal isOpen onClose={vi.fn()} />
      </StoryWrapper>,
    );

    const dialog = screen.getByRole("dialog", { name: "New Project" });
    await expect.element(dialog).toBeVisible();
    for (const label of [
      "Project Name *",
      "Operating Company",
      "Initial Project Stage",
      "Contract Value (AED)",
      "Target Completion Date",
      "Site Location",
      "Scope Summary",
    ]) {
      await expect.element(dialog.getByLabelText(label)).toBeVisible();
    }
    const create = dialog.getByRole("button", { name: "Create Project" });
    expect(
      create.element().getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(44);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(375);
  });
});
