import { CheckCircle2, PartyPopper } from "lucide-react";
import { TaskCard } from "./TaskCard";
import type { ActionSpec } from "./taskActions";
import {
  TASK_GROUP_LABELS,
  groupMyTasks,
  type TaskGroupKey,
} from "./taskGroups";
import type { WorkPerson, WorkTask } from "./workTypes";

const ORDER: TaskGroupKey[] = [
  "overdue",
  "today",
  "upcoming",
  "someday",
  "finished",
];

interface MyTasksViewProps {
  myTasks: WorkTask[];
  reviewQueue: WorkTask[];
  viewerId: string | undefined;
  byId: Map<string, WorkPerson>;
  onOpen: (task: WorkTask) => void;
  onAction: (task: WorkTask, spec: ActionSpec) => void;
}

export function MyTasksView({
  myTasks,
  reviewQueue,
  viewerId,
  byId,
  onOpen,
  onAction,
}: MyTasksViewProps) {
  const groups = groupMyTasks(myTasks);
  const hasOpenWork =
    groups.overdue.length +
      groups.today.length +
      groups.upcoming.length +
      groups.someday.length >
    0;

  return (
    <div className="space-y-6">
      {reviewQueue.length > 0 && (
        <section className="space-y-2 rounded-lg border border-violet-500/40 bg-violet-500/5 p-3">
          <h2 className="text-sm font-semibold text-violet-700 dark:text-violet-300">
            Waiting for your review ({reviewQueue.length})
          </h2>
          <div className="grid gap-2 lg:grid-cols-2">
            {reviewQueue.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                viewerId={viewerId}
                people={byId}
                showAssignee
                onOpen={onOpen}
                onAction={onAction}
              />
            ))}
          </div>
        </section>
      )}

      {!hasOpenWork && (
        <p className="flex items-center gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          <PartyPopper className="size-5" /> You&rsquo;re all caught up. New
          tasks assigned to you appear here instantly.
        </p>
      )}

      {ORDER.map((key) =>
        groups[key].length ? (
          <section key={key} className="space-y-2">
            <h2
              className={`flex items-center gap-2 text-sm font-semibold ${key === "overdue" ? "text-red-600 dark:text-red-400" : ""}`}
            >
              {key === "finished" && <CheckCircle2 className="size-4" />}
              {TASK_GROUP_LABELS[key]}
              <span className="text-xs font-normal text-muted-foreground">
                {groups[key].length}
              </span>
            </h2>
            <div className="grid gap-2 lg:grid-cols-2">
              {groups[key].map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  viewerId={viewerId}
                  people={byId}
                  onOpen={onOpen}
                  onAction={onAction}
                />
              ))}
            </div>
          </section>
        ) : null,
      )}
    </div>
  );
}
