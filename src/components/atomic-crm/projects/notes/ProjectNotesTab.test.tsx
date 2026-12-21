import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper, buildSale } from "@/test/StoryWrapper";
import { DEFAULT_USER } from "../../providers/fakerest/authProvider";
import type { Project, ProjectNote } from "../../types";
import { ProjectNotesTab } from "./ProjectNotesTab";

const project = { id: 5, tenant_id: 1, name: "Marina office" } as Project;
const colleague = buildSale({
  id: 99,
  first_name: "Sara",
  last_name: "Khan",
  administrator: false,
  user_id: "colleague",
});

const note = (overrides: Partial<ProjectNote>): ProjectNote => ({
  id: 1,
  tenant_id: 1,
  project_id: 5,
  sales_id: colleague.id,
  kind: "comment",
  review_status: null,
  text: "Site visit booked for Monday.",
  created_at: "2026-12-20T09:00:00Z",
  updated_at: "2026-12-20T09:00:00Z",
  ...overrides,
});

describe("ProjectNotesTab", () => {
  it("posts a comment and a review, and shows the latest verdict", async () => {
    const screen = await render(
      <StoryWrapper data={{ project_notes: [] }}>
        <ProjectNotesTab project={project} />
      </StoryWrapper>,
    );

    await expect
      .element(
        screen.getByText(
          "No comments or reviews yet. Start the project review above.",
        ),
      )
      .toBeVisible();

    await screen.getByRole("textbox").fill("DM drawings resubmitted.");
    await screen.getByRole("button", { name: "Post" }).click();
    await expect
      .element(screen.getByText("DM drawings resubmitted."))
      .toBeVisible();

    await screen.getByRole("radio", { name: "Review" }).click();
    await screen
      .getByLabelText("Review verdict")
      .selectOptions("needs_attention");
    await screen.getByRole("textbox").fill("DCD comments open for two weeks.");
    await screen.getByRole("button", { name: "Post" }).click();

    await expect.element(screen.getByText("Latest review:")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Reviews (1)" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Comments (1)" }))
      .toBeVisible();
  });

  it("says what is missing instead of posting an empty note", async () => {
    const screen = await render(
      <StoryWrapper data={{ project_notes: [] }}>
        <ProjectNotesTab project={project} />
      </StoryWrapper>,
    );

    await screen.getByRole("button", { name: "Post" }).click();

    await expect
      .element(screen.getByText("Write something before posting."))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "All (0)" }))
      .toBeVisible();
  });

  it("keeps the text and explains why when the CRM refuses the note", async () => {
    const screen = await render(
      <StoryWrapper
        data={{ project_notes: [] }}
        dataProvider={{
          create: () =>
            Promise.reject(
              new Error(
                'new row violates row-level security policy for table "project_notes"',
              ),
            ),
        }}
      >
        <ProjectNotesTab project={project} />
      </StoryWrapper>,
    );

    await screen.getByRole("textbox").fill("Handover planned for March.");
    await screen.getByRole("button", { name: "Post" }).click();

    await expect
      .element(screen.getByText("You are not allowed to post this note."))
      .toBeVisible();
    await expect
      .element(screen.getByRole("textbox"))
      .toHaveValue("Handover planned for March.");
  });

  it("lets people edit only their own notes and delete only theirs without manage rights", async () => {
    const screen = await render(
      <StoryWrapper
        data={{
          sales: [buildSale(), colleague],
          project_notes: [
            note({ id: 1 }),
            note({
              id: 2,
              sales_id: DEFAULT_USER.id,
              text: "My own note.",
              created_at: "2026-12-20T10:00:00Z",
              updated_at: "2026-12-20T10:00:00Z",
            }),
          ],
        }}
        authProvider={{
          canAccess: async ({ action }) => action !== "delete",
        }}
      >
        <ProjectNotesTab project={project} />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Sara Khan")).toBeVisible();
    await expect.element(screen.getByText("My own note.")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Edit" }).elements(),
    ).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Delete" }).elements(),
    ).toHaveLength(1);

    await screen.getByRole("button", { name: "Edit" }).click();
    await screen.getByRole("textbox").nth(1).fill("My own note, updated.");
    await screen.getByRole("button", { name: "Save" }).click();
    await expect
      .element(screen.getByText("My own note, updated."))
      .toBeVisible();

    await screen.getByRole("button", { name: "Delete" }).click();
    await screen.getByRole("button", { name: "Delete" }).click();
    await expect
      .element(screen.getByText("My own note, updated."))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByText("Site visit booked for Monday."))
      .toBeVisible();
  });
});
