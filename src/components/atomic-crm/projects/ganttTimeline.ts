import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  format,
  getDaysInMonth,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { ProjectMilestone } from "../types";
import type { TaskStatus, WorkTask } from "../work/workTypes";

export type GanttStatus = "done" | "in_progress" | "on_hold" | "not_started";
export type GanttScale = "weeks" | "months";

export interface GanttItem {
  id: string;
  kind: "milestone" | "task";
  title: string;
  start: Date;
  end: Date;
  status: GanttStatus;
}

export interface GanttItems {
  items: GanttItem[];
  /** Milestones and open tasks left off the chart because they have no due date. */
  undatedCount: number;
}

export interface GanttColumn {
  key: string;
  label: string;
  days: number;
}

export interface GanttTimeline {
  start: Date;
  totalDays: number;
  columns: GanttColumn[];
}

/** Cancelled tasks are not part of the plan, so they are left out. */
const TASK_STATUS: Record<TaskStatus, GanttStatus | null> = {
  todo: "not_started",
  in_progress: "in_progress",
  awaiting_review: "in_progress",
  on_hold: "on_hold",
  done: "done",
  cancelled: null,
};

const toDay = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const date = parseISO(value.slice(0, 10));
  return isValid(date) ? date : null;
};

/**
 * Turns the project's real milestones and tasks into chart rows. Nothing is
 * estimated: a milestone is a point on its due date, a task runs from when it
 * started (or was created) to its due date, and anything without a due date is
 * counted instead of being given an invented one.
 */
export function buildGanttItems(
  milestones: ProjectMilestone[],
  tasks: WorkTask[],
): GanttItems {
  const items: GanttItem[] = [];
  let undatedCount = 0;

  for (const milestone of milestones) {
    const due = toDay(milestone.due_date);
    if (!due) {
      undatedCount += 1;
      continue;
    }
    items.push({
      id: `milestone-${milestone.id}`,
      kind: "milestone",
      title: milestone.title,
      start: due,
      end: due,
      status: milestone.completed ? "done" : "not_started",
    });
  }

  for (const task of tasks) {
    const status = TASK_STATUS[task.status];
    if (!status) continue;
    const due = toDay(task.due_date);
    if (!due) {
      undatedCount += 1;
      continue;
    }
    const began = toDay(task.started_at) ?? toDay(task.created_at) ?? due;
    items.push({
      id: `task-${task.id}`,
      kind: "task",
      title: task.text,
      start: began > due ? due : began,
      end: due,
      status,
    });
  }

  items.sort((a, b) => a.start.getTime() - b.start.getTime());
  return { items, undatedCount };
}

/** Columns that cover every item and today, by week (Monday first) or month. */
export function buildTimeline(
  items: GanttItem[],
  today: Date,
  scale: GanttScale,
): GanttTimeline {
  const times = [today, ...items.flatMap((i) => [i.start, i.end])].map((d) =>
    d.getTime(),
  );
  const first = new Date(Math.min(...times));
  const last = new Date(Math.max(...times));
  const columns: GanttColumn[] = [];

  if (scale === "weeks") {
    const start = startOfWeek(first, { weekStartsOn: 1 });
    for (let week = start; week <= last; week = addDays(week, 7)) {
      columns.push({
        key: week.toISOString(),
        label: format(week, "d MMM"),
        days: 7,
      });
    }
    return { start, totalDays: columns.length * 7, columns };
  }

  const start = startOfMonth(first);
  for (let month = start; month <= last; month = addMonths(month, 1)) {
    columns.push({
      key: month.toISOString(),
      label: format(month, "MMM yyyy"),
      days: getDaysInMonth(month),
    });
  }
  const totalDays = columns.reduce((sum, c) => sum + c.days, 0);
  return { start, totalDays, columns };
}

/** Left offset and width of a bar, as percentages of the whole timeline. */
export function barPosition(
  timeline: GanttTimeline,
  start: Date,
  end: Date,
): { left: number; width: number } {
  const offset = differenceInCalendarDays(start, timeline.start);
  const length = differenceInCalendarDays(end, start) + 1;
  return {
    left: (offset / timeline.totalDays) * 100,
    width: (length / timeline.totalDays) * 100,
  };
}
