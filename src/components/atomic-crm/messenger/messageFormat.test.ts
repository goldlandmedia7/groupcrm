import { describe, expect, it } from "vitest";

import type { Message } from "../types";
import { buildThread, dayLabel, linkifyText, listTime } from "./messageFormat";

const ME = "user-me";
const message = (id: number, senderId: string, createdAt: string): Message => ({
  id,
  conversation_id: 1,
  sender_id: senderId,
  body: `message ${id}`,
  attachments: [],
  created_at: createdAt,
});

describe("buildThread", () => {
  it("groups messages from one person sent within a few minutes", () => {
    const thread = buildThread(
      [
        message(1, "other", "2026-12-24T09:00:00"),
        message(2, "other", "2026-12-24T09:03:00"),
        message(3, ME, "2026-12-24T09:04:00"),
        message(4, ME, "2026-12-24T09:30:00"),
      ],
      ME,
    );

    expect(thread.map((item) => item.startsGroup)).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect(thread.map((item) => item.isMine)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it("starts a new day and a new group at midnight", () => {
    const thread = buildThread(
      [
        message(1, "other", "2026-12-23T23:59:00"),
        message(2, "other", "2026-12-24T00:01:00"),
      ],
      ME,
    );

    expect(thread[1]).toMatchObject({ startsDay: true, startsGroup: true });
  });

  it("marks nothing as mine before the user is known", () => {
    const thread = buildThread(
      [message(1, ME, "2026-12-24T09:00:00")],
      undefined,
    );

    expect(thread[0].isMine).toBe(false);
  });
});

describe("dayLabel and listTime", () => {
  const now = new Date("2026-12-24T15:00:00");

  it("says Today and Yesterday instead of a date", () => {
    expect(dayLabel("2026-12-24T08:00:00", now)).toBe("Today");
    expect(dayLabel("2026-12-23T08:00:00", now)).toBe("Yesterday");
    expect(dayLabel("2026-12-01T08:00:00", now)).toMatch(/1/);
  });

  it("shows a time for today and a day name within the week", () => {
    expect(listTime("2026-12-24T08:05:00", now)).toMatch(/08:05|8:05/);
    expect(listTime("2026-12-23T08:05:00", now)).toBe("Yesterday");
    expect(listTime("2026-12-21T08:05:00", now)).toMatch(/Mon/);
    expect(listTime(undefined, now)).toBe("");
    expect(listTime("not a date", now)).toBe("");
  });
});

describe("linkifyText", () => {
  it("turns web addresses into links and leaves the rest as text", () => {
    expect(
      linkifyText("Drawings at https://example.com/a?b=1, see you."),
    ).toEqual([
      { kind: "text", value: "Drawings at " },
      { kind: "link", value: "https://example.com/a?b=1" },
      { kind: "text", value: ", see you." },
    ]);
  });

  it("never links other schemes", () => {
    expect(linkifyText("javascript:alert(1) and ftp://x")).toEqual([
      { kind: "text", value: "javascript:alert(1) and ftp://x" },
    ]);
  });
});
