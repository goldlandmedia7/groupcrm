import { WEEKDAY_LABELS, type WorkTask } from "./workTypes";

export type TaskGroupKey =
  "overdue" | "today" | "upcoming" | "someday" | "finished";

export const TASK_GROUP_LABELS: Record<TaskGroupKey, string> = {
  overdue: "Overdue",
  today: "Today",
  upcoming: "Upcoming",
  someday: "No due date",
  finished: "Finished today",
};

const OPEN_STATUSES = new Set(["todo", "in_progress", "on_hold"]);

const startOfDay = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** True for tasks still waiting on their assignee. */
export const isOpenTask = (task: WorkTask): boolean =>
  OPEN_STATUSES.has(task.status);

export const isOverdue = (task: WorkTask, now: Date = new Date()): boolean =>
  isOpenTask(task) &&
  task.due_date !== null &&
  new Date(task.due_date).getTime() < now.getTime();

/**
 * Groups a person's tasks for the My Day view. Tasks handed in for review
 * count as finished for their assignee; anything finished before today and
 * cancelled tasks are left out.
 */
export function groupMyTasks(
  tasks: WorkTask[],
  now: Date = new Date(),
): Record<TaskGroupKey, WorkTask[]> {
  const today = startOfDay(now).getTime();
  const tomorrow = today + 24 * 60 * 60 * 1000;
  const groups: Record<TaskGroupKey, WorkTask[]> = {
    overdue: [],
    today: [],
    upcoming: [],
    someday: [],
    finished: [],
  };
  for (const task of tasks) {
    if (task.status === "cancelled") continue;
    if (task.status === "done" || task.status === "awaiting_review") {
      const finishedAt = new Date(task.completed_at ?? task.updated_at);
      if (finishedAt.getTime() >= today) groups.finished.push(task);
      continue;
    }
    if (!task.due_date) {
      groups.someday.push(task);
      continue;
    }
    const due = new Date(task.due_date).getTime();
    if (due < now.getTime()) groups.overdue.push(task);
    else if (due < tomorrow) groups.today.push(task);
    else groups.upcoming.push(task);
  }
  const byDue = (a: WorkTask, b: WorkTask) =>
    (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
  for (const key of Object.keys(groups) as TaskGroupKey[]) {
    groups[key] = [...groups[key]].sort(byDue);
  }
  return groups;
}

export function formatDue(dueDate: string | null, now: Date = new Date()) {
  if (!dueDate) return "No due date";
  const due = new Date(dueDate);
  const dayDiff = Math.round(
    (startOfDay(due).getTime() - startOfDay(now).getTime()) / 86_400_000,
  );
  const time = due.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (dayDiff === 0) return `Today ${time}`;
  if (dayDiff === 1) return `Tomorrow ${time}`;
  if (dayDiff === -1) return `Yesterday ${time}`;
  return due.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const localDateInput = (date: Date = new Date()): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const describeWeekdays = (days: number[]): string => {
  const sorted = [...days].sort();
  if (sorted.length === 7) return "Every day";
  if (sorted.join() === "1,2,3,4,5") return "Mon–Fri";
  if (sorted.join() === "1,2,3,4,5,6") return "Mon–Sat";
  return sorted.map((day) => WEEKDAY_LABELS[day - 1]).join(", ");
};
