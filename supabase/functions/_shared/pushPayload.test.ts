// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  buildPushPayload,
  isExpiredSubscription,
  routeFor,
  secretsMatch,
  type NotificationRow,
} from "./pushPayload.ts";

const row = (overrides: Partial<NotificationRow>): NotificationRow => ({
  id: "6f1c2b2e-1d3a-4c55-9a77-0b8f2f6d1e10",
  notification_type: "task_assigned",
  title: "Task assigned",
  body: "Survey the site",
  conversation_id: null,
  payload: {},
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
    expect(routeFor(row({ payload: { call_id: 2 } }))).toBe("/messages");
  });

  it("ignores ids that are not numbers", () => {
    expect(routeFor(row({ payload: { deal_id: "../../x" } }))).toBe("/my-day");
  });
});

describe("buildPushPayload", () => {
  it("keeps the alert short and tags it like the in-app alert", () => {
    const payload = buildPushPayload(
      row({ title: "T".repeat(200), body: `  ${"b".repeat(400)}  ` }),
    );
    expect(payload.title).toHaveLength(80);
    expect(payload.body).toHaveLength(160);
    expect(payload.tag).toBe("alert-6f1c2b2e-1d3a-4c55-9a77-0b8f2f6d1e10");
  });

  it("leaves out an empty body", () => {
    expect(buildPushPayload(row({ body: "  " }))).not.toHaveProperty("body");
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
