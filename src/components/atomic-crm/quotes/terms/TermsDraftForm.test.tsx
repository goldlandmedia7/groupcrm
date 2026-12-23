import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { TermsDraftForm, type DraftState } from "./TermsDraftForm";

const initial: DraftState = {
  introduction: "Intro",
  preamble: "Please note the points below.",
  clauses: [
    { id: "c1", text: "First clause" },
    { id: "c2", text: "Second clause" },
  ],
  closing: "Closing",
  signatory_name: "",
  signatory_title: "Manager",
  change_note: "",
};

const renderForm = (
  overrides: Partial<Parameters<typeof TermsDraftForm>[0]> = {},
) => {
  const onSave = vi.fn<(state: DraftState) => void>();
  const onPublish = vi.fn<(state: DraftState) => void>();
  const result = render(
    <TermsDraftForm
      initial={initial}
      hasDraft
      draftVersion={2}
      publishedVersion={1}
      companyName="Sample Company LLC"
      busy={false}
      onSave={onSave}
      onPublish={onPublish}
      onDiscard={() => undefined}
      {...overrides}
    />,
  );
  return { result, onSave, onPublish };
};

describe("TermsDraftForm", () => {
  it("edits, reorders and adds clauses, then saves clean text", async () => {
    const { result, onSave } = renderForm();
    const screen = await result;

    await screen.getByRole("button", { name: "Move clause 2 up" }).click();
    await screen.getByRole("button", { name: "Add clause" }).click();
    await screen
      .getByLabelText("Clause 3", { exact: true })
      .fill("  Third clause  ");
    await screen
      .getByLabelText("Clause 3 sub-points, one per line")
      .fill("Point one\n\nPoint two");
    await screen.getByRole("button", { name: "Add clause" }).click(); // left empty
    await screen.getByRole("button", { name: "Save draft" }).click();

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].clauses).toEqual([
      { id: "c2", text: "Second clause" },
      { id: "c1", text: "First clause" },
      {
        id: expect.any(String),
        text: "Third clause",
        items: ["Point one", "Point two"],
      },
    ]);
  });

  it("previews the terms numbered, as a client reads them", async () => {
    const { result } = renderForm();
    const screen = await result;
    await screen.getByRole("button", { name: "Preview" }).click();
    await expect
      .element(
        screen.getByRole("heading", { name: "General terms & conditions" }),
      )
      .toBeVisible();
    await expect.element(screen.getByText("First clause")).toBeVisible();
  });

  it("cannot publish terms without a clause", async () => {
    const { result } = renderForm({
      initial: { ...initial, clauses: [] },
      hasDraft: false,
    });
    const screen = await result;
    await expect
      .element(screen.getByRole("button", { name: "Publish version 2" }))
      .toBeDisabled();
    await expect
      .element(screen.getByText("Add at least one clause to publish."))
      .toBeVisible();
  });
});
