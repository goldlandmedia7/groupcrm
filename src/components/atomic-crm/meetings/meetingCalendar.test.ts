import { describe, expect, it } from "vitest";

import {
  buildMeetingIcs,
  googleCalendarUrl,
  outlookCalendarUrl,
} from "./meetingCalendar";

const meeting = {
  id: 12,
  title: "Site review, phase 2; final",
  agenda: "Walk-through\nSnag list",
  scheduled_start: "2026-12-22T06:00:00Z",
  scheduled_end: "2026-12-22T06:30:00Z",
  join_code: "GL-ABCD-EFGH",
};
const JOIN = "https://qaconnect.example/#/m/GL-ABCD-EFGH";

describe("buildMeetingIcs", () => {
  it("creates a calendar event at the meeting's real time with the join link", () => {
    const ics = buildMeetingIcs(
      meeting,
      JOIN,
      new Date("2026-12-21T00:00:00Z"),
    );
    const unfolded = ics.replace(/\r\n /g, "");

    expect(unfolded).toContain("DTSTART:20261222T060000Z");
    expect(unfolded).toContain("DTEND:20261222T063000Z");
    expect(unfolded).toContain("UID:meeting-12@groupcrm");
    expect(unfolded).toContain(`URL:${JOIN}`);
    expect(unfolded).toContain("Passcode: GL-ABCD-EFGH");
  });

  it("escapes commas, semicolons and line breaks in the text", () => {
    const unfolded = buildMeetingIcs(meeting, JOIN).replace(/\r\n /g, "");

    expect(unfolded).toContain("SUMMARY:Site review\\, phase 2\\; final");
    expect(unfolded).toContain("Walk-through\\nSnag list");
  });

  it("keeps every line within the 75-character limit", () => {
    const longest = Math.max(
      ...buildMeetingIcs(meeting, JOIN)
        .split("\r\n")
        .map((line) => line.length),
    );

    expect(longest).toBeLessThanOrEqual(75);
  });

  it("gives a meeting without an end time a 30-minute slot", () => {
    const ics = buildMeetingIcs({ ...meeting, scheduled_end: "" }, JOIN);

    expect(ics).toContain("DTEND:20261222T063000Z");
  });
});

describe("calendar links", () => {
  it("fills in Google Calendar with the title, time and join link", () => {
    const url = new URL(googleCalendarUrl(meeting, JOIN));

    expect(url.searchParams.get("text")).toBe(meeting.title);
    expect(url.searchParams.get("dates")).toBe(
      "20261222T060000Z/20261222T063000Z",
    );
    expect(url.searchParams.get("details")).toContain(JOIN);
  });

  it("fills in Outlook with the title and start time", () => {
    const url = new URL(outlookCalendarUrl(meeting, JOIN));

    expect(url.searchParams.get("subject")).toBe(meeting.title);
    expect(url.searchParams.get("startdt")).toBe("2026-12-22T06:00:00.000Z");
  });
});
