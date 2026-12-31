import { Capacitor } from "@capacitor/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

const page = vi.hoisted(() => ({ reloadPage: vi.fn() }));
vi.mock("@/lib/reloadPage", () => page);

import { UpdatePrompt } from "./UpdatePrompt";

const TITLE = "A new version of Connect is ready";

/** A stand-in for the browser's service worker container. */
const fakeWorker = ({ isWaiting }: { isWaiting: boolean }) => {
  const container = new EventTarget();
  const waiting = {
    // The browser hands the page over once the waiting worker is let in.
    postMessage: vi.fn(() => {
      registration.waiting = null;
      container.dispatchEvent(new Event("controllerchange"));
    }),
  };
  const installing = new EventTarget();
  const registration = Object.assign(new EventTarget(), {
    active: {},
    installing: null as EventTarget | null,
    waiting: isWaiting ? waiting : (null as typeof waiting | null),
    update: vi.fn(async () => undefined),
  });
  Object.assign(container, {
    controller: {},
    ready: Promise.resolve(registration),
    getRegistration: async () => registration,
  });
  vi.spyOn(navigator, "serviceWorker", "get").mockReturnValue(
    container as unknown as ServiceWorkerContainer,
  );
  return {
    waiting,
    registration,
    switchedElsewhere: () =>
      container.dispatchEvent(new Event("controllerchange")),
    release: () => {
      registration.installing = installing;
      registration.dispatchEvent(new Event("updatefound"));
      registration.waiting = waiting;
      installing.dispatchEvent(new Event("statechange"));
    },
  };
};

describe("UpdatePrompt", () => {
  beforeEach(() => {
    page.reloadPage.mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = "";
  });

  it("appears when a new version arrives while Connect is open", async () => {
    const worker = fakeWorker({ isWaiting: false });
    const screen = await render(<UpdatePrompt />);
    await expect
      .poll(() => worker.registration.update.mock.calls.length)
      .toBe(1);
    expect(screen.getByText(TITLE).query()).toBeNull();

    worker.release();

    await expect.element(screen.getByText(TITLE)).toBeVisible();
    expect(page.reloadPage).not.toHaveBeenCalled();
  });

  it("switches to the new version on Update", async () => {
    const worker = fakeWorker({ isWaiting: true });
    const screen = await render(<UpdatePrompt />);

    await screen.getByRole("button", { name: "Update" }).click();

    await expect.poll(() => page.reloadPage.mock.calls.length).toBe(1);
    expect(worker.waiting.postMessage).toHaveBeenCalledWith({
      type: "SKIP_WAITING",
    });
  });

  it("asks before reloading when another tab was updated", async () => {
    const worker = fakeWorker({ isWaiting: false });
    const screen = await render(<UpdatePrompt />);

    worker.switchedElsewhere();

    await expect.element(screen.getByText(TITLE)).toBeVisible();
    expect(page.reloadPage).not.toHaveBeenCalled();
    await screen.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => page.reloadPage.mock.calls.length).toBe(1);
  });

  it("goes away on Later", async () => {
    fakeWorker({ isWaiting: true });
    const screen = await render(<UpdatePrompt />);

    await screen.getByRole("button", { name: "Later" }).click();

    await expect.element(screen.getByText(TITLE)).not.toBeInTheDocument();
  });

  it("does not interrupt a guest in a meeting", async () => {
    window.location.hash = "#/m/GL-ABCD";
    const worker = fakeWorker({ isWaiting: true });
    const screen = await render(<UpdatePrompt />);
    await expect
      .poll(() => worker.registration.update.mock.calls.length)
      .toBe(1);

    expect(screen.getByText(TITLE).query()).toBeNull();
  });

  it("does nothing inside the Android app", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    const worker = fakeWorker({ isWaiting: true });
    const screen = await render(<UpdatePrompt />);

    expect(screen.getByText(TITLE).query()).toBeNull();
    expect(worker.registration.update).not.toHaveBeenCalled();
  });
});
