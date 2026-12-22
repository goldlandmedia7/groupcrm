import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { InstallAppPrompt } from "./InstallAppPrompt";
import { OfflineBanner } from "./OfflineBanner";

/** A stand-in for Chrome's install event. */
const offerInstall = (outcome: "accepted" | "dismissed" = "accepted") => {
  const event = new Event("beforeinstallprompt", { cancelable: true });
  const prompt = vi.fn(async () => undefined);
  Object.assign(event, {
    prompt,
    userChoice: Promise.resolve({ outcome }),
  });
  window.dispatchEvent(event);
  return { event, prompt };
};

const setUserAgent = (value: string) =>
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(value);

describe("InstallAppPrompt", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stays hidden until the browser offers installing", async () => {
    const screen = await render(<InstallAppPrompt />);

    await expect
      .element(screen.getByText("Install Connect"))
      .not.toBeInTheDocument();
  });

  it("opens the browser's install dialog from its own button", async () => {
    const screen = await render(<InstallAppPrompt />);
    const { event, prompt } = offerInstall("accepted");

    expect(event.defaultPrevented).toBe(true);
    await screen.getByRole("button", { name: "Install" }).click();

    expect(prompt).toHaveBeenCalledOnce();
    await expect
      .element(screen.getByText("Install Connect"))
      .not.toBeInTheDocument();
  });

  it("explains Add to Home Screen on an iPhone", async () => {
    setUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1",
    );
    const screen = await render(<InstallAppPrompt />);

    await expect.element(screen.getByText("Add to Home Screen")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Install" }))
      .not.toBeInTheDocument();
  });

  it("stays away for a month after Not now", async () => {
    const first = await render(<InstallAppPrompt />);
    offerInstall();
    await first.getByRole("button", { name: "Not now" }).first().click();
    await expect
      .element(first.getByText("Install Connect"))
      .not.toBeInTheDocument();
    first.unmount();

    const again = await render(<InstallAppPrompt />);
    offerInstall();
    await expect
      .element(again.getByText("Install Connect"))
      .not.toBeInTheDocument();
  });
});

describe("OfflineBanner", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("appears when the connection drops and goes when it returns", async () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const screen = await render(<OfflineBanner />);
    await expect
      .element(page.getByText(/You are offline/))
      .not.toBeInTheDocument();

    onLine.mockReturnValue(false);
    window.dispatchEvent(new Event("offline"));
    await expect
      .element(screen.getByText(/changes are not saved until you reconnect/))
      .toBeVisible();

    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await expect
      .element(page.getByText(/You are offline/))
      .not.toBeInTheDocument();
  });
});
