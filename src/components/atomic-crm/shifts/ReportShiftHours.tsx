import {
  formatClockTime,
  formatHours,
  secondsOf,
  shiftState,
  type WorkShift,
} from "./shiftTime";
import { useNow } from "./useShifts";

/** One person's shift hours for the day, shown with their daily report. */
export function ReportShiftHours({ shifts }: { shifts: WorkShift[] }) {
  const now = useNow(
    shifts.some((shift) => !shift.ended_at),
    30_000,
  );
  if (!shifts.length) {
    return (
      <p className="text-sm text-muted-foreground">No shift clocked this day</p>
    );
  }
  const last = shifts[shifts.length - 1];
  const needsCorrection = shifts.some(
    (shift) => shiftState(shift, now) === "review",
  );
  return (
    <p className="text-sm">
      <span className="font-medium">
        Shift: {formatHours(secondsOf(shifts, "work", now))} worked
      </span>{" "}
      <span className="text-muted-foreground">
        ({formatClockTime(shifts[0].started_at)} –{" "}
        {last.ended_at ? formatClockTime(last.ended_at) : "still clocked in"},
        break {formatHours(secondsOf(shifts, "break", now))})
      </span>
      {needsCorrection && (
        <span className="text-red-700 dark:text-red-300">
          {" "}
          · a shift needs correction
        </span>
      )}
    </p>
  );
}
