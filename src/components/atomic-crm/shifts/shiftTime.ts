export interface ShiftSegment {
  id: number;
  kind: "work" | "break";
  project_id: number | null;
  note: string | null;
  started_at: string;
  ended_at: string | null;
  project: { name: string } | null;
}

export interface WorkShift {
  id: number;
  tenant_id: number;
  user_id: string;
  work_date: string;
  started_at: string;
  ended_at: string | null;
  needs_review: boolean;
  corrected_by: string | null;
  corrected_at: string | null;
  correction_reason: string | null;
  segments: ShiftSegment[];
}

export type ShiftState = "working" | "break" | "finished" | "review";

/** Matches the database: an older open shift is a forgotten clock-out. */
const FORGOTTEN_AFTER_MS = 16 * 3_600_000;

export const openSegment = (shift: WorkShift): ShiftSegment | undefined =>
  shift.segments.find((segment) => !segment.ended_at);

type ShiftSpan = Pick<
  WorkShift,
  "user_id" | "work_date" | "started_at" | "ended_at" | "needs_review"
>;

/** A work period on a project, with the shift it belongs to. */
export interface ProjectSegment {
  id: number;
  started_at: string;
  ended_at: string | null;
  shift: ShiftSpan;
}

export function shiftState(
  shift: Pick<WorkShift, "started_at" | "ended_at" | "needs_review"> &
    Partial<Pick<WorkShift, "segments">>,
  now: number,
): ShiftState {
  if (shift.needs_review) return "review";
  if (shift.ended_at) return "finished";
  if (now - new Date(shift.started_at).getTime() > FORGOTTEN_AFTER_MS) {
    return "review";
  }
  return shift.segments?.find((segment) => !segment.ended_at)?.kind === "break"
    ? "break"
    : "working";
}

export const segmentSeconds = (
  segment: Pick<ShiftSegment, "started_at" | "ended_at">,
  now: number,
): number => {
  const end = segment.ended_at ? new Date(segment.ended_at).getTime() : now;
  return Math.max(0, (end - new Date(segment.started_at).getTime()) / 1000);
};

/** Seconds of one kind across shifts; shifts needing correction count none. */
export const secondsOf = (
  shifts: WorkShift[],
  kind: ShiftSegment["kind"],
  now: number,
): number =>
  shifts
    .filter((shift) => shiftState(shift, now) !== "review")
    .flatMap((shift) => shift.segments)
    .filter((segment) => segment.kind === kind)
    .reduce((sum, segment) => sum + segmentSeconds(segment, now), 0);

/** 27000 -> "7h 30m". */
export const formatHours = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
};

/** 27005 -> "07:30:05". */
export const formatTimer = (seconds: number): string => {
  const total = Math.floor(seconds);
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
};

export const formatClockTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Today's date in Dubai, the day a new shift is recorded under. */
export const dubaiToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

/** "2026-12" -> its first and last day. */
export function monthRange(month: string): { from: string; to: string } {
  const [year, index] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${lastDay}` };
}

/** Quotes a CSV cell; a leading = + - @ must not run as a formula in Excel. */
const csvCell = (value: string | number): string => {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

export const toCsv = (rows: Array<Array<string | number>>): string =>
  rows.map((row) => row.map(csvCell).join(",")).join("\r\n");

/** Seconds per day and person, newest day first. */
export function hoursByDay(segments: ProjectSegment[], now: number) {
  const rows = new Map<
    string,
    { day: string; userId: string; seconds: number }
  >();
  for (const segment of segments) {
    if (shiftState(segment.shift, now) === "review") {
      continue;
    }
    const key = `${segment.shift.work_date}|${segment.shift.user_id}`;
    const seconds =
      (rows.get(key)?.seconds ?? 0) + segmentSeconds(segment, now);
    rows.set(key, {
      day: segment.shift.work_date,
      userId: segment.shift.user_id,
      seconds,
    });
  }
  return [...rows.values()].sort((a, b) => b.day.localeCompare(a.day));
}
