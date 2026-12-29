import { afterEach, describe, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({ addListener: vi.fn(), minimizeApp: vi.fn() }));
vi.mock("@capacitor/app", () => ({ App: app }));

import { handleNativeBack } from "./nativeBackButton";

const pressBack = (canGoBack: boolean) => {
  handleNativeBack();
  app.addListener.mock.calls[0][1]({ canGoBack });
};

describe("Android Back button", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    app.addListener.mockReset();
    app.minimizeApp.mockReset();
  });

  it("goes one step back when there is a previous page", () => {
    const back = vi.spyOn(window.history, "back").mockReturnValue(undefined);
    pressBack(true);
    expect(back).toHaveBeenCalledOnce();
    expect(app.minimizeApp).not.toHaveBeenCalled();
  });

  it("leaves the app from the first screen", () => {
    const back = vi.spyOn(window.history, "back").mockReturnValue(undefined);
    pressBack(false);
    expect(app.minimizeApp).toHaveBeenCalledOnce();
    expect(back).not.toHaveBeenCalled();
  });
});
