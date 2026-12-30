import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";
import { HoldToConfirmButton } from "./HoldToConfirmButton";

const LONG_ENOUGH = { delay: 1200 };

const renderButton = async () => {
  const onConfirm = vi.fn();
  const screen = await render(
    <HoldToConfirmButton onConfirm={onConfirm}>
      Hold to delete
    </HoldToConfirmButton>,
  );
  return {
    onConfirm,
    button: screen.getByRole("button", { name: "Hold to delete" }),
  };
};

describe("HoldToConfirmButton", () => {
  it("acts once when held", async () => {
    const { button, onConfirm } = await renderButton();

    await button.click(LONG_ENOUGH);

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a quick or double click", async () => {
    const { button, onConfirm } = await renderButton();

    await button.click();
    await button.dblClick();
    await new Promise((resolve) => setTimeout(resolve, 1200));

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it.each(["Enter", " "])("acts when the %j key is held", async (key) => {
    const { button, onConfirm } = await renderButton();
    (button.element() as HTMLElement).focus();
    const name = key === " " ? "Space" : key;

    await userEvent.keyboard(`{${name}}`);
    expect(onConfirm).not.toHaveBeenCalled();

    await userEvent.keyboard(`{${name}>}`);
    await expect.poll(() => onConfirm.mock.calls.length).toBe(1);
    await userEvent.keyboard(`{/${name}}`);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("cancels when it loses focus while held", async () => {
    const { button, onConfirm } = await renderButton();
    const element = button.element() as HTMLElement;
    element.focus();

    await userEvent.keyboard("{Enter>}");
    element.blur();
    await new Promise((resolve) => setTimeout(resolve, 1200));

    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.keyboard("{/Enter}");
  });

  it("acts at once for a screen reader's click, which cannot be held", async () => {
    const { button, onConfirm } = await renderButton();

    (button.element() as HTMLElement).click();

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
