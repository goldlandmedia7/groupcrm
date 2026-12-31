import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore } from "ra-core";
import type { DirectCall } from "./callsApi";

const api = vi.hoisted(() => ({
  startDirectCall: vi.fn(),
  answerDirectCall: vi.fn(),
  endDirectCall: vi.fn(),
  expireDirectCalls: vi.fn(),
  getDirectCall: vi.fn(),
  findRingingCallFor: vi.fn(),
  getCallMeeting: vi.fn(),
  getPersonName: vi.fn(),
  subscribeToMyCalls: vi.fn(),
}));
vi.mock("./callsApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));
// What is audible right now.
const sounds = vi.hoisted(() => new Set<string>());
const play = vi.hoisted(() => (name: string) => () => {
  sounds.add(name);
  return () => void sounds.delete(name);
});
vi.mock("./ringtone", () => ({
  startRingtone: play("ringtone"),
  startRingback: play("ringback"),
}));
vi.mock("../meetings/MeetingPanel", () => ({
  MeetingPanel: ({
    meeting,
    onEndCall,
  }: {
    meeting: { title: string };
    onEndCall: () => void;
  }) => (
    <div>
      <p>In call: {meeting.title}</p>
      <button onClick={onEndCall}>Hang up</button>
    </div>
  ),
}));

import { LiveCallCenter } from "./CallCenter";
import { requestCall } from "./callsApi";

const ME = "00000000-0000-0000-0000-0000000000a1";
const OMAR = "00000000-0000-0000-0000-0000000000b2";

const call = (overrides: Partial<DirectCall>): DirectCall => ({
  id: 5,
  tenant_id: 1,
  caller_id: OMAR,
  callee_id: ME,
  meeting_id: 77,
  mode: "video",
  status: "ringing",
  created_at: new Date().toISOString(),
  answered_at: null,
  ended_at: null,
  ...overrides,
});

// The realtime listener the call center registered.
let pushCall: (row: DirectCall) => void = () => undefined;
let reconnect: () => void = () => undefined;

// Renders, then waits until the call center listens for calls and requests.
const renderCenter = async () => {
  await render(
    <CoreAdminContext store={memoryStore()}>
      <LiveCallCenter userId={ME} />
    </CoreAdminContext>,
  );
  await expect.poll(() => api.subscribeToMyCalls.mock.calls.length).toBe(1);
};

describe("CallCenter", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.subscribeToMyCalls.mockImplementation(
      (
        _userId: string,
        onChange: (row: DirectCall) => void,
        onConnected: () => void,
      ) => {
        pushCall = onChange;
        reconnect = onConnected;
        return () => undefined;
      },
    );
    sounds.clear();
    api.findRingingCallFor.mockResolvedValue(null);
    api.getDirectCall.mockImplementation(async (id: number) => call({ id }));
    api.getPersonName.mockResolvedValue("Omar Khan");
    api.getCallMeeting.mockResolvedValue({ id: 77, title: "Omar → Me" });
    api.endDirectCall.mockResolvedValue("ended");
    api.expireDirectCalls.mockResolvedValue(undefined);
  });

  it("rings with the caller's name and joins the call on Accept", async () => {
    api.answerDirectCall.mockResolvedValue("accepted");
    await renderCenter();

    pushCall(call({}));
    const card = page.getByRole("alertdialog", {
      name: "Incoming call from Omar Khan",
    });
    await expect.element(card).toBeVisible();
    await page.getByRole("button", { name: "Accept" }).click();

    await expect.element(page.getByText("In call: Omar → Me")).toBeVisible();
    expect(api.answerDirectCall).toHaveBeenCalledWith(5, true);
  });

  it("shows a call that rang while this tab was asleep", async () => {
    await renderCenter();
    await expect.poll(() => api.findRingingCallFor.mock.calls.length).toBe(1);

    api.findRingingCallFor.mockResolvedValue(call({}));
    window.dispatchEvent(new Event("focus"));

    await expect
      .element(
        page.getByRole("alertdialog", {
          name: "Incoming call from Omar Khan",
        }),
      )
      .toBeVisible();
  });

  it("rings for a call the live connection missed while it was down", async () => {
    await renderCenter();
    await expect.poll(() => api.findRingingCallFor.mock.calls.length).toBe(1);

    api.findRingingCallFor.mockResolvedValue(call({}));
    reconnect();

    await expect.element(page.getByRole("alertdialog")).toBeVisible();
    await expect.poll(() => [...sounds]).toEqual(["ringtone"]);
  });

  it("rings at the push for a call when the live connection is dead", async () => {
    await renderCenter();
    await expect.poll(() => api.findRingingCallFor.mock.calls.length).toBe(1);

    api.findRingingCallFor.mockResolvedValue(call({}));
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent("message", { data: { type: "groupcrm:incoming-call" } }),
    );

    await expect.element(page.getByRole("alertdialog")).toBeVisible();
  });

  it("rings even when the caller's name cannot be loaded", async () => {
    api.getPersonName.mockRejectedValue(new Error("offline"));
    await renderCenter();

    pushCall(call({}));

    await expect
      .element(
        page.getByRole("alertdialog", {
          name: "Incoming call from A colleague",
        }),
      )
      .toBeVisible();
    await expect.poll(() => [...sounds]).toEqual(["ringtone"]);
  });

  it("keeps ringing when this device's clock is wrong", async () => {
    await renderCenter();

    pushCall(
      call({ created_at: new Date(Date.now() - 600_000).toISOString() }),
    );

    // The database is asked, and says that the call still rings.
    await expect.poll(() => api.getDirectCall.mock.calls.length).toBe(1);
    await expect.element(page.getByRole("alertdialog")).toBeVisible();
    await expect.poll(() => [...sounds]).toEqual(["ringtone"]);
  });

  it("does not ring again when an old answer arrives after Decline", async () => {
    api.answerDirectCall.mockResolvedValue("declined");
    await renderCenter();
    pushCall(call({}));
    await page.getByRole("button", { name: "Decline" }).click();
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();

    pushCall(call({}));
    pushCall(call({ id: 6, caller_id: "c3" }));

    await expect.element(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("button", { name: "Decline" }).click();
    expect(api.answerDirectCall.mock.calls).toEqual([
      [5, false],
      [6, false],
    ]);
  });

  it("stops ringing on Decline", async () => {
    api.answerDirectCall.mockResolvedValue("declined");
    await renderCenter();

    pushCall(call({}));
    await page.getByRole("button", { name: "Decline" }).click();

    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.answerDirectCall).toHaveBeenCalledWith(5, false);
  });

  it("stops ringing when the caller hangs up first", async () => {
    await renderCenter();

    pushCall(call({}));
    await expect.element(page.getByRole("alertdialog")).toBeVisible();
    pushCall(call({ status: "cancelled" }));

    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("stops ringing after the ring time and marks the call missed", async () => {
    await renderCenter();
    api.getDirectCall.mockResolvedValue(call({ status: "missed" }));

    pushCall(call({ created_at: new Date(Date.now() - 44_800).toISOString() }));

    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
    await expect.poll(() => api.expireDirectCalls.mock.calls.length).toBe(1);
  });

  it("shows Calling… and opens the call when the other person accepts", async () => {
    api.startDirectCall.mockResolvedValue(9);
    await renderCenter();

    requestCall({ calleeId: OMAR, calleeName: "Omar Khan", mode: "audio" });
    await expect
      .element(page.getByRole("heading", { name: "Calling Omar Khan…" }))
      .toBeVisible();
    await expect
      .poll(() => api.startDirectCall.mock.calls[0])
      .toEqual([OMAR, "audio"]);

    pushCall(
      call({ id: 9, caller_id: ME, callee_id: OMAR, status: "accepted" }),
    );
    await expect.element(page.getByText("In call: Omar → Me")).toBeVisible();

    await page.getByRole("button", { name: "Hang up" }).click();
    await expect.poll(() => api.endDirectCall.mock.calls[0]).toEqual([9]);
  });

  it("closes my side when the other person hangs up", async () => {
    api.answerDirectCall.mockResolvedValue("accepted");
    await renderCenter();
    pushCall(call({}));
    await page.getByRole("button", { name: "Accept" }).click();
    await expect.element(page.getByText("In call: Omar → Me")).toBeVisible();

    pushCall(call({ status: "ended" }));

    await expect
      .element(page.getByText("In call: Omar → Me"))
      .not.toBeInTheDocument();
  });

  it("tells the caller when the call is declined", async () => {
    api.startDirectCall.mockResolvedValue(9);
    await renderCenter();

    requestCall({ calleeId: OMAR, calleeName: "Omar Khan", mode: "video" });
    await expect.element(page.getByText("Video call · ringing")).toBeVisible();
    await expect.poll(() => [...sounds]).toEqual(["ringback"]);
    pushCall(
      call({ id: 9, caller_id: ME, callee_id: OMAR, status: "declined" }),
    );

    await expect
      .element(page.getByText("Omar Khan declined the call."))
      .toBeVisible();
    await expect.poll(() => [...sounds]).toEqual([]);
  });

  it("shows why a call could not start", async () => {
    api.startDirectCall.mockRejectedValue(
      new Error("This person is on another call"),
    );
    await renderCenter();

    requestCall({ calleeId: OMAR, calleeName: "Omar Khan", mode: "video" });

    await expect
      .element(page.getByText("This person is on another call"))
      .toBeVisible();
  });

  it("lets the caller cancel while it rings", async () => {
    api.startDirectCall.mockResolvedValue(9);
    await renderCenter();

    requestCall({ calleeId: OMAR, calleeName: "Omar Khan", mode: "video" });
    await expect.element(page.getByText("Video call · ringing")).toBeVisible();
    await page.getByRole("button", { name: "Cancel call" }).click();

    await expect.poll(() => api.endDirectCall.mock.calls[0]).toEqual([9]);
    await expect
      .element(page.getByRole("heading", { name: "Calling Omar Khan…" }))
      .not.toBeInTheDocument();
  });
});
