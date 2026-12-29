import { ME } from "../work/workFixtures";
import type { WorkShift } from "./shiftTime";

export const hoursAgo = (hours: number): string =>
  new Date(Date.now() - hours * 3_600_000).toISOString();

/** ME worked 2 h on Al Noor Villa, had a 1 h break, and finished an hour ago. */
export const buildShift = (overrides: Partial<WorkShift> = {}): WorkShift => ({
  id: 1,
  tenant_id: 1,
  user_id: ME,
  work_date: "2026-12-29",
  started_at: hoursAgo(4),
  ended_at: hoursAgo(1),
  needs_review: false,
  corrected_by: null,
  corrected_at: null,
  correction_reason: null,
  segments: [
    {
      id: 1,
      kind: "work",
      project_id: 5,
      note: null,
      started_at: hoursAgo(4),
      ended_at: hoursAgo(2),
      project: { name: "Al Noor Villa" },
    },
    {
      id: 2,
      kind: "break",
      project_id: null,
      note: null,
      started_at: hoursAgo(2),
      ended_at: hoursAgo(1),
      project: null,
    },
  ],
  ...overrides,
});

/** An open shift that started `hours` ago and is all work. */
export const openShift = (hours: number, overrides: Partial<WorkShift> = {}) =>
  buildShift({
    started_at: hoursAgo(hours),
    ended_at: null,
    segments: [
      {
        id: 9,
        kind: "work",
        project_id: null,
        note: null,
        started_at: hoursAgo(hours),
        ended_at: null,
        project: null,
      },
    ],
    ...overrides,
  });
