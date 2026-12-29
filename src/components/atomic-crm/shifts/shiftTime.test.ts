import { describe, expect, it } from "vitest";
import { buildShift, hoursAgo, openShift } from "./shiftFixtures";
import {
  dubaiToday,
  formatHours,
  hoursByDay,
  monthRange,
  secondsOf,
  shiftState,
  toCsv,
} from "./shiftTime";

const now = () => Date.now();

describe("shift time", () => {
  it("counts work and break time apart", () => {
    const shifts = [buildShift()];
    expect(formatHours(secondsOf(shifts, "work", now()))).toBe("2h 00m");
    expect(formatHours(secondsOf(shifts, "break", now()))).toBe("1h 00m");
  });

  it("keeps counting an open shift", () => {
    expect(secondsOf([openShift(3)], "work", now())).toBeCloseTo(10_800, -1);
  });

  it("counts no hours for a forgotten clock-out", () => {
    const forgotten = openShift(20);
    const flagged = buildShift({ needs_review: true });
    expect(shiftState(forgotten, now())).toBe("review");
    expect(secondsOf([forgotten, flagged], "work", now())).toBe(0);
  });

  it("uses the Dubai date near midnight", () => {
    expect(dubaiToday(new Date("2026-12-29T19:59:00Z"))).toBe("2026-12-29");
    expect(dubaiToday(new Date("2026-12-29T20:01:00Z"))).toBe("2026-12-30");
  });

  it("covers whole months, leap years included", () => {
    expect(monthRange("2028-02")).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
    });
  });

  it("adds up a person's periods per day and skips shifts to correct", () => {
    const span = {
      user_id: "a",
      work_date: "2026-12-28",
      started_at: hoursAgo(5),
      ended_at: hoursAgo(1),
      needs_review: false,
    };
    const period = (id: number, from: number, to: number, shift = span) => ({
      id,
      started_at: hoursAgo(from),
      ended_at: hoursAgo(to),
      shift,
    });
    const rows = hoursByDay(
      [
        period(1, 5, 4),
        period(2, 3, 1),
        period(3, 9, 1, { ...span, user_id: "b", needs_review: true }),
      ],
      now(),
    );
    expect(rows).toHaveLength(1);
    expect(formatHours(rows[0].seconds)).toBe("3h 00m");
  });

  it("stops a project name running as an Excel formula", () => {
    expect(toCsv([['=HYPERLINK("x")', 2]])).toBe(`"'=HYPERLINK(""x"")","2"`);
  });
});
