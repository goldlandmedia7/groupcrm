import {
  addDays,
  endOfMonth,
  format,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";

export const CALENDAR_KINDS = [
  "task",
  "followup",
  "closing",
  "meeting",
] as const;
export type CalendarEventKind = (typeof CALENDAR_KINDS)[number];

export const KIND_LABELS: Record<CalendarEventKind, string> = {
  task: "Tasks",
  followup: "Lead follow-ups",
  closing: "Expected closings",
  meeting: "Meetings",
};

/** Colour of each type's dot in the calendar and its filter chips. */
export const KIND_DOT: Record<CalendarEventKind, string> = {
  task: "bg-blue-500",
  followup: "bg-amber-500",
  closing: "bg-emerald-500",
  meeting: "bg-violet-500",
};

export interface CalendarEvent {
  id: string;
  kind: CalendarEventKind;
  title: string;
  start: Date;
  end: Date | null;
  /** True when only the day matters (task due dates, closing dates). */
  allDay: boolean;
  isDone: boolean;
  href: string;
}

export interface TaskRow {
  id: number | string;
  text?: string | null;
  status?: string | null;
  due_date?: string | null;
  done_date?: string | null;
}

/** A row of the lead inbox (table leads). */
export interface FollowupRow {
  id: number | string;
  title?: string | null;
  stage?: string | null;
  service?: string | null;
  next_followup_at?: string | null;
  contacts?: { first_name?: string | null; last_name?: string | null } | null;
}

/** A lead on the Leads board (table deals), with its follow-up date. */
export interface DealFollowupRow {
  id: number | string;
  name?: string | null;
  stage?: string | null;
  next_follow_up?: string | null;
}

export interface ClosingRow {
  id: number | string;
  name?: string | null;
  stage?: string | null;
  expected_closing_date?: string | null;
}

export interface MeetingRow {
  id: number | string;
  title?: string | null;
  status?: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
}

const WEEK_OPTIONS = { weekStartsOn: 1 } as const;
/** Lead and deal stages that end the sales process: no follow-up or closing date applies. */
const CLOSED_STAGE = /^(won|lost|junk)/i;

const dayOnly = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const date = parseISO(value.slice(0, 10));
  return isValid(date) ? date : null;
};

const instant = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const date = parseISO(value);
  return isValid(date) ? date : null;
};

export function taskToEvent(row: TaskRow): CalendarEvent | null {
  const due = dayOnly(row.due_date);
  if (!due || row.status === "cancelled") return null;
  return {
    id: `task-${row.id}`,
    kind: "task",
    title: row.text?.trim() || "Untitled task",
    start: due,
    end: null,
    allDay: true,
    isDone:
      row.status === "done" ||
      row.status === "completed" ||
      Boolean(row.done_date),
    href: `/my-day?task=${row.id}`,
  };
}

export function followupToEvent(row: FollowupRow): CalendarEvent | null {
  const at = instant(row.next_followup_at);
  if (!at || CLOSED_STAGE.test(row.stage ?? "")) return null;
  const person = [row.contacts?.first_name, row.contacts?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  return {
    id: `followup-${row.id}`,
    kind: "followup",
    title: `Follow up: ${row.title?.trim() || person || row.service?.trim() || `lead #${row.id}`}`,
    start: at,
    end: null,
    allDay: false,
    isDone: false,
    href: `/leads/${row.id}/show`,
  };
}

export function dealFollowupToEvent(
  row: DealFollowupRow,
): CalendarEvent | null {
  const at = instant(row.next_follow_up);
  if (!at || CLOSED_STAGE.test(row.stage ?? "")) return null;
  return {
    id: `deal-followup-${row.id}`,
    kind: "followup",
    title: `Follow up: ${row.name?.trim() || `lead #${row.id}`}`,
    start: at,
    end: null,
    allDay: false,
    isDone: false,
    href: `/deals/${row.id}/show`,
  };
}

export function closingToEvent(row: ClosingRow): CalendarEvent | null {
  const day = dayOnly(row.expected_closing_date);
  if (!day || CLOSED_STAGE.test(row.stage ?? "")) return null;
  return {
    id: `closing-${row.id}`,
    kind: "closing",
    title: `Expected close: ${row.name?.trim() || `#${row.id}`}`,
    start: day,
    end: null,
    allDay: true,
    isDone: false,
    href: `/deals/${row.id}/show`,
  };
}

export function meetingToEvent(row: MeetingRow): CalendarEvent | null {
  const start = instant(row.scheduled_start);
  if (!start || row.status === "cancelled") return null;
  return {
    id: `meeting-${row.id}`,
    kind: "meeting",
    title: row.title?.trim() || "Meeting",
    start,
    end: instant(row.scheduled_end),
    allDay: false,
    isDone: row.status === "ended" || row.status === "missed",
    href: `/meetings/${row.id}/show`,
  };
}

/** First and last (exclusive) day shown in a Monday-first month grid. */
export function monthGridRange(month: Date): { start: Date; end: Date } {
  return {
    start: startOfWeek(startOfMonth(month), WEEK_OPTIONS),
    // Midnight after the last week (endOfWeek would give 23:59 and add a day).
    end: addDays(startOfWeek(endOfMonth(month), WEEK_OPTIONS), 7),
  };
}

/** Every day of the month grid, whole weeks, Monday first. */
export function monthGridDays(month: Date): Date[] {
  const { start, end } = monthGridRange(month);
  const days: Date[] = [];
  for (let day = start; day < end; day = addDays(day, 1)) days.push(day);
  return days;
}

export const dayKey = (date: Date): string => format(date, "yyyy-MM-dd");

/** Events per local day, all-day items first, then by start time. */
export function groupByDay(
  events: CalendarEvent[],
): Map<string, CalendarEvent[]> {
  const sorted = [...events].sort(
    (a, b) =>
      Number(b.allDay) - Number(a.allDay) ||
      a.start.getTime() - b.start.getTime() ||
      a.title.localeCompare(b.title),
  );
  const byDay = new Map<string, CalendarEvent[]>();
  for (const event of sorted) {
    const key = dayKey(event.start);
    byDay.set(key, [...(byDay.get(key) ?? []), event]);
  }
  return byDay;
}

export const eventTime = (event: CalendarEvent): string =>
  event.allDay ? "All day" : format(event.start, "HH:mm");
