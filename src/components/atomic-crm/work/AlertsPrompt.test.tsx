import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

const push = vi.hoisted(() => ({
  getPushState: vi.fn(),
  enablePush: vi.fn(),
  disablePush: vi.fn(),
  isPushOptedOut: vi.fn(),
  setPushOptedOut: vi.fn(),
}));
vi.mock("./pushSubscription", () => push);

import { AlertsPrompt } from "./AlertsPrompt";

const renderPrompt = (path = "/") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AlertsPrompt />
        <p>Page</p>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AlertsPrompt", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.values(push).forEach((mock) => mock.mockReset());
    push.getPushState.mockResolvedValue("off");
    push.isPushOptedOut.mockReturnValue(false);
  });

  it("turns alerts on and goes away", async () => {
    push.enablePush.mockImplementation(async () => {
      push.getPushState.mockResolvedValue("on");
    });
    const screen = await renderPrompt();

    await screen.getByRole("button", { name: "Turn on alerts" }).click();

    await expect
      .element(screen.getByRole("complementary"))
      .not.toBeInTheDocument();
  });

  it("says why alerts could not be turned on", async () => {
    push.enablePush.mockRejectedValue(
      new Error("Notifications were not allowed."),
    );
    const screen = await renderPrompt();

    await screen.getByRole("button", { name: "Turn on alerts" }).click();

    await expect
      .element(screen.getByText("Notifications were not allowed."))
      .toBeVisible();
  });

  it("tells a person who blocked notifications how to allow them", async () => {
    push.getPushState.mockResolvedValue("blocked");
    const screen = await renderPrompt();

    await expect
      .element(screen.getByText(/Notifications are blocked/))
      .toBeVisible();
    expect(
      screen.getByRole("button", { name: "Turn on alerts" }).query(),
    ).toBeNull();
  });

  it("stays away after Not now", async () => {
    const first = await renderPrompt();
    await first.getByRole("button", { name: "Not now" }).click();
    await first.unmount();

    const second = await renderPrompt();
    await expect.element(second.getByText("Page")).toBeVisible();
    await expect.poll(() => push.getPushState.mock.calls.length).toBe(2);
    expect(second.getByRole("complementary").query()).toBeNull();
  });

  it("does not nag a person who turned alerts off", async () => {
    push.isPushOptedOut.mockReturnValue(true);
    const screen = await renderPrompt();
    await expect.poll(() => push.getPushState.mock.calls.length).toBe(1);
    await expect.element(screen.getByText("Page")).toBeVisible();
    expect(screen.getByRole("complementary").query()).toBeNull();
  });
});
