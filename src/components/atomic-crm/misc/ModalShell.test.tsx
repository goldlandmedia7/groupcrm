import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { ModalShell } from "./ModalShell";

const renderForm = async (onClose: () => void) =>
  render(
    <ModalShell id="test" title="Add a note" onClose={onClose}>
      <label>
        Note
        <input />
      </label>
    </ModalShell>,
  );

describe("Closing a form window", () => {
  it("closes straight away when nothing was typed", async () => {
    const onClose = vi.fn();
    const screen = await renderForm(onClose);

    await screen.getByRole("button", { name: "Close" }).click();

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("asks before throwing away what was typed, and keeps it on Keep editing", async () => {
    const onClose = vi.fn();
    const screen = await renderForm(onClose);
    await screen.getByLabelText("Note").fill("Call the client back");

    await screen.getByRole("button", { name: "Close" }).click();
    await expect
      .element(screen.getByText("Discard your changes?"))
      .toBeVisible();
    await screen.getByRole("button", { name: "Keep editing" }).click();

    expect(onClose).not.toHaveBeenCalled();
    await expect
      .element(screen.getByLabelText("Note"))
      .toHaveValue("Call the client back");
  });

  it("asks on Escape too, and closes once the person chooses Discard changes", async () => {
    const onClose = vi.fn();
    const screen = await renderForm(onClose);
    await screen.getByLabelText("Note").fill("Draft");

    await userEvent.keyboard("{Escape}");
    await screen.getByRole("button", { name: "Discard changes" }).click();

    expect(onClose).toHaveBeenCalledOnce();
  });
});
