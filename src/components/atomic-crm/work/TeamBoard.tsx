import { useState } from "react";
import { TaskCard } from "./TaskCard";
import type { ActionSpec } from "./taskActions";
import { isOverdue } from "./taskGroups";
import {
  STATUS_LABELS,
  personName,
  type TaskStatus,
  type WorkPerson,
  type WorkTask,
} from "./workTypes";

const COLUMNS: TaskStatus[] = [
  "todo",
  "in_progress",
  "on_hold",
  "awaiting_review",
  "done",
];

interface TeamBoardProps {
  tasks: WorkTask[];
  viewerId: string | undefined;
  people: WorkPerson[];
  byId: Map<string, WorkPerson>;
  onOpen: (task: WorkTask) => void;
  onAction: (task: WorkTask, spec: ActionSpec) => void;
}

/** Live status board of everyone's tasks the viewer may see. */
export function TeamBoard({
  tasks,
  viewerId,
  people,
  byId,
  onOpen,
  onAction,
}: TeamBoardProps) {
  const [personId, setPersonId] = useState("");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const visible = tasks.filter(
    (task) =>
      task.status !== "cancelled" &&
      (!personId || task.assignee_user_id === personId) &&
      (!onlyOverdue || isOverdue(task)),
  );

  const perPerson = people
    .map((person) => {
      const own = tasks.filter(
        (task) => task.assignee_user_id === person.user_id,
      );
      return {
        person,
        open: own.filter((task) =>
          ["todo", "in_progress", "on_hold"].includes(task.status),
        ).length,
        overdue: own.filter((task) => isOverdue(task)).length,
        done: own.filter((task) => task.status === "done").length,
      };
    })
    .filter((row) => row.open + row.done > 0);

  return (
    <section className="space-y-4">
      {perPerson.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {perPerson.map(({ person, open, overdue, done }) => (
            <button
              key={person.user_id}
              type="button"
              aria-pressed={personId === person.user_id}
              onClick={() =>
                setPersonId((current) =>
                  current === person.user_id ? "" : person.user_id,
                )
              }
              className={`min-w-36 shrink-0 rounded-lg border p-2.5 text-left text-xs ${personId === person.user_id ? "border-primary bg-primary/5" : "bg-card"}`}
            >
              <span className="block truncate text-sm font-medium">
                {personName(person)}
              </span>
              <span className="text-muted-foreground">
                {open} open · {done} done
              </span>
              {overdue > 0 && (
                <span className="ml-1 font-medium text-red-600 dark:text-red-400">
                  · {overdue} overdue
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by person"
          className="h-10 rounded-md border bg-background px-2 text-sm"
          value={personId}
          onChange={(event) => setPersonId(event.target.value)}
        >
          <option value="">Everyone</option>
          {people.map((person) => (
            <option key={person.user_id} value={person.user_id}>
              {personName(person)}
            </option>
          ))}
        </select>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={onlyOverdue}
            onChange={(event) => setOnlyOverdue(event.target.checked)}
          />
          Overdue only
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {COLUMNS.map((status) => {
          const column = visible.filter((task) => task.status === status);
          return (
            <div
              key={status}
              className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted/40 p-2"
            >
              <h3 className="flex items-center justify-between px-1 text-sm font-semibold">
                {STATUS_LABELS[status]}
                <span className="rounded-full bg-background px-2 text-xs font-medium text-muted-foreground">
                  {column.length}
                </span>
              </h3>
              {column.length === 0 ? (
                <p className="px-1 py-3 text-xs text-muted-foreground">
                  Nothing here
                </p>
              ) : (
                column.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    viewerId={viewerId}
                    people={byId}
                    showAssignee
                    onOpen={onOpen}
                    onAction={onAction}
                  />
                ))
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
