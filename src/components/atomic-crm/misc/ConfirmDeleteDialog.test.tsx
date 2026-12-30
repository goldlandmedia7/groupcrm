import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog";

/** Longer than the hold the button asks for. */
const HOLD = { delay: 1200 };

const APPROVED =
  "An approved quotation cannot be deleted. Mark it as rejected first if it was approved by mistake.";

const renderDialog = (onDelete: () => Promise<void>) => {
  const onClose = vi.fn();
  const fallback = vi.fn(() => Promise.resolve());
  const screen = render(
    <ConfirmDeleteDialog
      id="test-delete"
      title="Delete quotation?"
      description={<p>QT-2026-0001 will be deleted for everyone.</p>}
      deleteLabel="Hold to delete quotation"
      keepLabel="Keep quotation"
      onDelete={onDelete}
      onClose={onClose}
      fallback={{
        label: "Mark as rejected",
        appliesTo: (message) => message.includes("approved quotation"),
        hint: "Marking it rejected keeps the record.",
        run: fallback,
      }}
    />,
  );
  return { screen, onClose, fallback };
};

describe("ConfirmDeleteDialog", () => {
  it("deletes and closes when the server agrees", async () => {
    const onDelete = vi.fn(() => Promise.resolve());
    const { screen, onClose } = renderDialog(onDelete);

    await (
      await screen
    )
      .getByRole("button", { name: "Hold to delete quotation" })
      .click(HOLD);

    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("shows the server's reason and offers the safer step instead", async () => {
    const {
      screen: pending,
      onClose,
      fallback,
    } = renderDialog(() => Promise.reject(new Error(APPROVED)));
    const screen = await pending;

    await screen
      .getByRole("button", { name: "Hold to delete quotation" })
      .click(HOLD);

    await expect.element(screen.getByRole("alert")).toBeVisible();
    expect(screen.getByRole("alert").element().textContent).toContain(
      "approved quotation cannot be deleted",
    );
    expect(
      screen.getByRole("button", { name: "Hold to delete quotation" }).query(),
    ).toBeNull();
    await screen.getByRole("button", { name: "Mark as rejected" }).click();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it("keeps the dialog open with the reason when another refusal comes back", async () => {
    const { screen: pending, onClose } = renderDialog(() =>
      Promise.reject(
        new Error("This quotation has 1 invoice(s), so it cannot be deleted."),
      ),
    );
    const screen = await pending;

    await screen
      .getByRole("button", { name: "Hold to delete quotation" })
      .click(HOLD);

    await expect.element(screen.getByText(/has 1 invoice\(s\)/)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Mark as rejected" }).query(),
    ).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
