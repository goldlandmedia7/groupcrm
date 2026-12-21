import type { Meeting } from "../types";

type CalendarMeeting = Pick<
  Meeting,
  "id" | "title" | "agenda" | "scheduled_start" | "scheduled_end" | "join_code"
>;

const DEFAULT_MINUTES = 30;

function endOf(meeting: CalendarMeeting): Date {
  const start = new Date(meeting.scheduled_start);
  const end = meeting.scheduled_end ? new Date(meeting.scheduled_end) : null;
  return end && end > start
    ? end
    : new Date(start.getTime() + DEFAULT_MINUTES * 60 * 1000);
}

/** 20261221T060000Z */
const icsTime = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

/** Escapes text for an iCalendar property value (RFC 5545 3.3.11). */
const icsText = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");

/** Folds lines longer than 75 characters, as calendar apps expect. */
const fold = (line: string) => {
  const parts: string[] = [];
  for (let i = 0; i < line.length; i += 74) parts.push(line.slice(i, i + 74));
  return parts.join("\r\n ");
};

function details(meeting: CalendarMeeting, joinUrl: string): string {
  return [
    meeting.agenda?.trim(),
    `Join: ${joinUrl}`,
    `Passcode: ${meeting.join_code}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** An .ics calendar file for Outlook, Apple Calendar and others. */
export function buildMeetingIcs(
  meeting: CalendarMeeting,
  joinUrl: string,
  now: Date = new Date(),
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Group CRM//Meetings//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:meeting-${meeting.id}@groupcrm`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(new Date(meeting.scheduled_start))}`,
    `DTEND:${icsTime(endOf(meeting))}`,
    `SUMMARY:${icsText(meeting.title)}`,
    `DESCRIPTION:${icsText(details(meeting, joinUrl))}`,
    `LOCATION:${icsText(joinUrl)}`,
    `URL:${joinUrl}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(meeting.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Opens Google Calendar with the meeting filled in. */
export function googleCalendarUrl(
  meeting: CalendarMeeting,
  joinUrl: string,
): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: meeting.title,
    dates: `${icsTime(new Date(meeting.scheduled_start))}/${icsTime(endOf(meeting))}`,
    details: details(meeting, joinUrl),
    location: joinUrl,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Opens Outlook on the web (work or personal) with the meeting filled in. */
export function outlookCalendarUrl(
  meeting: CalendarMeeting,
  joinUrl: string,
): string {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: meeting.title,
    startdt: new Date(meeting.scheduled_start).toISOString(),
    enddt: endOf(meeting).toISOString(),
    body: details(meeting, joinUrl),
    location: joinUrl,
  });
  return `https://outlook.office.com/calendar/0/deeplink/compose?${params}`;
}

/** Saves the .ics file through the browser's normal download. */
export function downloadMeetingIcs(
  meeting: CalendarMeeting,
  joinUrl: string,
): void {
  const blob = new Blob([buildMeetingIcs(meeting, joinUrl)], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${meeting.title.replace(/[^\w -]+/g, "").trim() || "meeting"}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}
