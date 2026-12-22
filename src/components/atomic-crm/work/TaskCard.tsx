import {
  AlertTriangle,
  CalendarClock,
  ListChecks,
  Repeat,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { availableActions, type ActionSpec } from "./taskActions";
import { formatDue, isOverdue } from "./taskGroups";
import { TaskRecordLink } from "./TaskRecordLink";
import { useChecklistProgress } from "./useWorkData";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  STATUS_LABELS,
  STATUS_STYLES,
  personName,
  type WorkPerson,
  type WorkTask,
} from "./workTypes";

interface TaskCardProps {
  task: WorkTask;
  viewerId: string | undefined;
  people: Map<string, WorkPerson>;
  /** Show who the task is assigned to (team views). */
  showAssignee?: boolean;
  /** Show the project or lead the task belongs to (off inside that record). */
  showRecord?: boolean;
  onOpen: (task: WorkTask) => void;
  onAction: (task: WorkTask, spec: ActionSpec) => void;
}

export function TaskCard({
  task,
  viewerId,
  people,
  showAssignee = false,
  showRecord = true,
  onOpen,
  onAction,
}: TaskCardProps) {
  const overdue = isOverdue(task);
  const checklist = useChecklistProgress().data?.get(task.id);
  // Keep the card compact: up to two quick actions, the rest in the drawer.
  const actions = availableActions(task, viewerId)
    .filter((spec) => spec.action !== "cancel" && spec.action !== "reopen")
    .slice(0, 2);
  const assignee = task.assignee_user_id
    ? people.get(task.assignee_user_id)
    : undefined;

  return (
    <article
      className={cn(
        "rounded-lg border bg-card p-3 shadow-xs transition-colors",
        overdue && "border-red-500/50",
      )}
    >
      <button
        type="button"
        className="block w-full min-w-0 text-left"
        onClick={() => onOpen(task)}
      >
        <div className="flex items-start justify-between gap-2">
          <h3
            className={cn(
              "min-w-0 break-words text-sm font-medium",
              task.status === "done" && "text-muted-foreground line-through",
            )}
          >
            {task.text || "Untitled task"}
          </h3>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
              STATUS_STYLES[task.status],
            )}
          >
            {STATUS_LABELS[task.status]}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span
            className={cn(
              "inline-flex items-center gap-1",
              overdue && "font-medium text-red-600 dark:text-red-400",
            )}
          >
            {overdue ? (
              <AlertTriangle className="size-3.5" />
            ) : (
              <CalendarClock className="size-3.5" />
            )}
            {formatDue(task.due_date)}
          </span>
          {showRecord && <TaskRecordLink task={task} asText />}
          {task.priority !== "normal" && (
            <span className={PRIORITY_STYLES[task.priority]}>
              {PRIORITY_LABELS[task.priority]}
            </span>
          )}
          {showAssignee && (
            <span className="inline-flex items-center gap-1">
              <UserRound className="size-3.5" />
              {personName(assignee)}
            </span>
          )}
          {checklist && checklist.total > 0 && (
            <span
              className={cn(
                "inline-flex items-center gap-1",
                checklist.done === checklist.total &&
                  "text-emerald-700 dark:text-emerald-400",
              )}
              aria-label={`Checklist ${checklist.done} of ${checklist.total} done`}
            >
              <ListChecks className="size-3.5" />
              {checklist.done}/{checklist.total}
            </span>
          )}
          {task.recurrence_id && (
            <span className="inline-flex items-center gap-1">
              <Repeat className="size-3.5" /> Recurring
            </span>
          )}
        </div>
        {task.status === "on_hold" && task.hold_reason && (
          <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
            On hold: {task.hold_reason}
          </p>
        )}
        {task.review_comment && task.status === "in_progress" && (
          <p className="mt-1.5 text-xs text-violet-700 dark:text-violet-300">
            Changes requested: {task.review_comment}
          </p>
        )}
      </button>
      {actions.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {actions.map((spec) => (
            <Button
              key={spec.action}
              size="sm"
              variant={spec.primary ? "default" : "outline"}
              className="h-9 min-w-20 flex-1 sm:h-8 sm:flex-none"
              onClick={() => onAction(task, spec)}
            >
              {spec.label}
            </Button>
          ))}
        </div>
      )}
    </article>
  );
}
