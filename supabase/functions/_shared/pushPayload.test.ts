// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  buildPushPayload,
  isExpiredSubscription,
  routeFor,
  secretsMatch,
  ttlSecondsFor,
  type NotificationRow,
} from "./pushPayload.ts";

const NOW = Date.UTC(2026, 11, 31, 8, 0, 0);

const row = (overrides: Partial<NotificationRow>): NotificationRow => ({
  id: "6f1c2b2e-1d3a-4c55-9a77-0b8f2f6d1e10",
  notification_type: "task_assigned",
  title: "Task assigned",
  body: "Survey the site",
  conversation_id: null,
  payload: {},
  created_at: new Date(NOW).toISOString(),
  ...overrides,
});

describe("routeFor", () => {
  it("opens the conversation for a message", () => {
    expect(
      routeFor(row({ notification_type: "message", conversation_id: 12 })),
    ).toBe("/messages?c=12");
  });

  it("opens the record an alert is about", () => {
    expect(routeFor(row({ payload: { task_id: 4 } }))).toBe("/my-day?task=4");
    expect(routeFor(row({ payload: { deal_id: "31" } }))).toBe(
      "/deals/31/show",
    );
    expect(routeFor(row({ payload: { meeting_id: 7 } }))).toBe(
      "/meetings/7/show",
    );
    expect(routeFor(row({ payload: { project_id: 8 } }))).toBe(
      "/projects/8/show",
    );
    expect(routeFor(row({ payload: { shift_id: 8 } }))).toBe(
      "/my-day?tab=shifts",
    );
  });

  it("opens a call where it can be answered, not its meeting page", () => {
    expect(routeFor(row({ payload: { call_id: 2, meeting_id: 7 } }))).toBe(
      "/messages",
    );
  });

  it("opens a whole page only when it is a known one", () => {
    expect(routeFor(row({ payload: { path: "/invoices" } }))).toBe("/invoices");
    expect(routeFor(row({ payload: { path: "//evil.example" } }))).toBe(
      "/my-day",
    );
  });

  it("ignores ids that are not numbers", () => {
    expect(routeFor(row({ payload: { deal_id: "../../x" } }))).toBe("/my-day");
  });
});

describe("buildPushPayload", () => {
  it("keeps the alert short and tags it like the in-app alert", () => {
    const payload = buildPushPayload(
      row({ title: "T".repeat(200), body: `  ${"b".repeat(400)}  ` }),
      NOW,
    );
    expect(payload.title).toHaveLength(80);
    expect(payload.body).toHaveLength(160);
    expect(payload.tag).toBe("alert-6f1c2b2e-1d3a-4c55-9a77-0b8f2f6d1e10");
  });

  it("leaves out an empty body", () => {
    expect(buildPushPayload(row({ body: "  " }), NOW)).not.toHaveProperty(
      "body",
    );
  });
});

describe("calls and chats", () => {
  const call = row({
    notification_type: "call_incoming",
    payload: { call_id: 5, meeting_id: 7 },
  });

  it("rings only for the rest of the 45 seconds", () => {
    const payload = buildPushPayload(call, NOW + 10_000);
    expect(payload.kind).toBe("call");
    expect(payload.ringMs).toBe(35_000);
    expect(ttlSecondsFor(call, NOW + 10_000)).toBe(35);
  });

  it("does not send a call that already stopped ringing", () => {
    expect(ttlSecondsFor(call, NOW + 46_000)).toBe(0);
  });

  it("keeps other alerts for a day", () => {
    expect(ttlSecondsFor(row({}), NOW + 46_000)).toBe(86_400);
  });

  it("replaces the ringing alert with the missed call", () => {
    const missed = row({
      notification_type: "call_missed",
      payload: { call_id: 5 },
    });
    expect(buildPushPayload(missed, NOW).tag).toBe(
      buildPushPayload(call, NOW).tag,
    );
    expect(buildPushPayload(missed, NOW).kind).toBe("alert");
  });

  it("keeps one alert per chat", () => {
    const message = row({ notification_type: "message", conversation_id: 12 });
    expect(buildPushPayload(message, NOW).tag).toBe("chat-12");
  });
});

describe("secretsMatch", () => {
  it("accepts only the exact secret", () => {
    expect(secretsMatch("s3cret-value", "s3cret-value")).toBe(true);
    expect(secretsMatch("s3cret-valuX", "s3cret-value")).toBe(false);
    expect(secretsMatch("s3cret", "s3cret-value")).toBe(false);
    expect(secretsMatch(null, "s3cret-value")).toBe(false);
    expect(secretsMatch("anything", undefined)).toBe(false);
  });
});

describe("isExpiredSubscription", () => {
  it("treats 404 and 410 as a device that is gone", () => {
    expect(isExpiredSubscription(410)).toBe(true);
    expect(isExpiredSubscription(404)).toBe(true);
    expect(isExpiredSubscription(429)).toBe(false);
  });
});
