import type { Meeting } from "../types";

/** How soon before the start a meeting can already be joined. */
export const JOIN_EARLY_MINUTES = 10;

export interface MeetingTiming {
  /** Plain words for when the meeting is, e.g. "Starts in 5 min". */
  when: string;
  /** Short status for the badge, e.g. "Upcoming". */
  status: string;
  /** True when it makes sense to offer "Join" now. */
  canJoin: boolean;
}

const MINUTE = 60 * 1000;

function zoneOf(meeting: Pick<Meeting, "timezone">): string {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: meeting.timezone });
    return meeting.timezone || "Asia/Dubai";
  } catch {
    return "Asia/Dubai";
  }
}

function dayKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

function clock(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** "Today 10:00", "Tomorrow 10:00" or "Tue 23 Dec, 10:00". */
export function describeDay(date: Date, now: Date, timeZone: string): string {
  const day = dayKey(date, timeZone);
  if (day === dayKey(now, timeZone)) return `Today ${clock(date, timeZone)}`;
  const tomorrow = new Date(now.getTime() + 24 * 60 * MINUTE);
  if (day === dayKey(tomorrow, timeZone))
    return `Tomorrow ${clock(date, timeZone)}`;
  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
  return `${dateLabel}, ${clock(date, timeZone)}`;
}

function minutesLabel(minutes: number): string {
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

export function describeMeetingTiming(
  meeting: Pick<
    Meeting,
    "status" | "scheduled_start" | "updated_at" | "timezone"
  >,
  now: Date = new Date(),
): MeetingTiming {
  const timeZone = zoneOf(meeting);
  const start = new Date(meeting.scheduled_start);

  if (meeting.status === "live") {
    // Instant calls start when created; scheduled ones may start late.
    const startedAt =
      start.getTime() <= now.getTime() ? start : new Date(meeting.updated_at);
    const minutes = Math.max(
      0,
      Math.round((now.getTime() - startedAt.getTime()) / MINUTE),
    );
    return {
      when:
        minutes < 1
          ? "In progress · just started"
          : `In progress · started ${minutesLabel(minutes)} ago`,
      status: "Live now",
      canJoin: true,
    };
  }
  if (meeting.status === "cancelled") {
    return {
      when: describeDay(start, now, timeZone),
      status: "Cancelled",
      canJoin: false,
    };
  }
  if (meeting.status === "ended") {
    return {
      when: describeDay(start, now, timeZone),
      status: "Finished",
      canJoin: false,
    };
  }

  const minutesToStart = Math.round((start.getTime() - now.getTime()) / MINUTE);
  if (minutesToStart < 0) {
    return {
      when: `Was due ${describeDay(start, now, timeZone)}`,
      status: "Not started",
      canJoin: true,
    };
  }
  if (minutesToStart <= JOIN_EARLY_MINUTES) {
    return {
      when: `Starts in ${minutesLabel(minutesToStart)}`,
      status: "Starting soon",
      canJoin: true,
    };
  }
  if (minutesToStart < 60) {
    return {
      when: `Starts in ${minutesLabel(minutesToStart)}`,
      status: "Upcoming",
      canJoin: false,
    };
  }
  return {
    when: describeDay(start, now, timeZone),
    status: "Upcoming",
    canJoin: false,
  };
}
