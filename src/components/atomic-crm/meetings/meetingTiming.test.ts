import { describe, expect, it } from "vitest";

import { describeMeetingTiming } from "./meetingTiming";

// 10:00 in Dubai.
const NOW = new Date("2026-12-21T06:00:00Z");
const at = (minutesFromNow: number) =>
  new Date(NOW.getTime() + minutesFromNow * 60 * 1000).toISOString();

const meeting = (
  status: "scheduled" | "live" | "ended" | "cancelled",
  start: string,
  timezone = "Asia/Dubai",
) => ({ status, scheduled_start: start, updated_at: start, timezone });

describe("describeMeetingTiming", () => {
  it("says how long a live call has been going and offers Join", () => {
    expect(describeMeetingTiming(meeting("live", at(-12)), NOW)).toEqual({
      when: "In progress · started 12 min ago",
      status: "Live now",
      canJoin: true,
    });
  });

  it("offers Join shortly before the start", () => {
    expect(describeMeetingTiming(meeting("scheduled", at(5)), NOW)).toEqual({
      when: "Starts in 5 min",
      status: "Starting soon",
      canJoin: true,
    });
  });

  it("does not offer Join an hour or more ahead, and names the day", () => {
    const later = describeMeetingTiming(meeting("scheduled", at(120)), NOW);
    const tomorrow = describeMeetingTiming(
      meeting("scheduled", at(24 * 60)),
      NOW,
    );

    expect(later).toMatchObject({ when: "Today 12:00", canJoin: false });
    expect(tomorrow.when).toBe("Tomorrow 10:00");
  });

  it("uses plain words for finished and cancelled meetings", () => {
    expect(describeMeetingTiming(meeting("ended", at(-90)), NOW)).toMatchObject(
      { status: "Finished", canJoin: false },
    );
    expect(
      describeMeetingTiming(meeting("cancelled", at(60)), NOW),
    ).toMatchObject({ status: "Cancelled", canJoin: false });
  });

  it("falls back to Dubai time for an unknown time zone", () => {
    expect(
      describeMeetingTiming(meeting("scheduled", at(120), "Not/AZone"), NOW)
        .when,
    ).toBe("Today 12:00");
  });
});
