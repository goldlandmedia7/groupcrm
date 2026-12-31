import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sound = vi.hoisted(() => ({ playChime: vi.fn() }));
vi.mock("@/lib/alertSound", () => sound);
const system = vi.hoisted(() => ({ showSystemNotification: vi.fn() }));
vi.mock("@/lib/systemNotification", () => system);

import { raiseAlert, type AlertRow } from "./raiseAlert";

const row = (overrides: Partial<AlertRow> = {}): AlertRow => ({
  id: "n-1",
  notification_type: "message",
  title: "Omar",
  body: "Are you there?",
  payload: {},
  conversation_id: 12,
  ...overrides,
});
const call = row({
  notification_type: "call_incoming",
  payload: { call_id: 5 },
  conversation_id: null,
});

const page = (visibility: DocumentVisibilityState, hasFocus: boolean) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
  vi.spyOn(document, "hasFocus").mockReturnValue(hasFocus);
};

describe("raiseAlert", () => {
  beforeEach(() => {
    sound.playChime.mockReset();
    system.showSystemNotification.mockReset().mockResolvedValue(true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("only chimes while the person is using Connect", async () => {
    page("visible", true);
    await raiseAlert(row(), "/messages?c=12");
    expect(sound.playChime).toHaveBeenCalled();
    expect(system.showSystemNotification).not.toHaveBeenCalled();
  });

  it("shows a system notification when Connect is visible behind another program", async () => {
    page("visible", false);
    await raiseAlert(row(), "/messages?c=12");
    expect(system.showSystemNotification).toHaveBeenCalledWith(
      "Omar",
      expect.objectContaining({
        body: "Are you there?",
        route: "/messages?c=12",
        tag: "chat-12",
        alertId: "n-1",
      }),
    );
    expect(sound.playChime).not.toHaveBeenCalled();
  });

  it("chimes in a background tab when notifications are not allowed", async () => {
    page("hidden", false);
    system.showSystemNotification.mockResolvedValue(false);
    await raiseAlert(row(), "/messages?c=12");
    expect(sound.playChime).toHaveBeenCalled();
  });

  it("keeps a call on screen, and leaves its sound to the ringtone", async () => {
    page("hidden", false);
    await raiseAlert(call, "/messages");
    expect(system.showSystemNotification).toHaveBeenCalledWith(
      "Omar",
      expect.objectContaining({ kind: "call", tag: "call-5" }),
    );
    page("visible", true);
    await raiseAlert(call, "/messages");
    expect(sound.playChime).not.toHaveBeenCalled();
  });
});
