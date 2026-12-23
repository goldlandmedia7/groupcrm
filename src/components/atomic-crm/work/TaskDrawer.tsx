import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotify } from "ra-core";
import { MessageSquare, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { availableActions, type ActionSpec } from "./taskActions";
import { TaskChecklist } from "./TaskChecklist";
import { TaskRecordLink } from "./TaskRecordLink";
import { taskRecord } from "./taskRecord";
import { formatDue } from "./taskGroups";
import { WORK_KEY } from "./useWorkData";
import { addTaskComment, listTaskActivity } from "./workApi";
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  STATUS_STYLES,
  personName,
  type TaskActivity,
  type TaskStatus,
  type WorkPerson,
  type WorkTask,
} from "./workTypes";
import { LinesSkeleton } from "../misc/Skeletons";

interface TaskDrawerProps {
  task: WorkTask;
  viewerId: string | undefined;
  people: Map<string, WorkPerson>;
  onAction: (task: WorkTask, spec: ActionSpec) => void;
  onClose: () => void;
}

const statusLabel = (value: string | null) =>
  value && value in STATUS_LABELS
    ? STATUS_LABELS[value as TaskStatus]
    : (value ?? "");

function describe(
  entry: TaskActivity,
  people: Map<string, WorkPerson>,
): string {
  switch (entry.kind) {
    case "created":
      return "created the task";
    case "assigned":
      return `assigned it to ${personName(people.get(entry.to_value ?? ""))}`;
    case "due_changed":
      return `changed the due date to ${formatDue(entry.to_value)}`;
    case "reviewed":
      return entry.to_value === "done" ? "approved the work" : "sent it back";
    case "commented":
      return "commented";
    case "status_changed":
      return `moved it to ${statusLabel(entry.to_value)}`;
    case "checklist_added":
      return "added a checklist step";
    case "checklist_done":
      return "ticked a checklist step";
    case "checklist_reopened":
      return "unticked a checklist step";
    case "checklist_removed":
      return "removed a checklist step";
  }
}

export function TaskDrawer({
  task,
  viewerId,
  people,
  onAction,
  onClose,
}: TaskDrawerProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [comment, setComment] = useState("");
  const [isSending, setIsSending] = useState(false);
  const activity = useQuery({
    queryKey: [...WORK_KEY, "activity", task.id],
    queryFn: () => listTaskActivity(task.id),
    meta: { persist: false },
  });

  const sendComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!comment.trim()) return;
    setIsSending(true);
    try {
      await addTaskComment(task.id, comment.trim());
      setComment("");
      await queryClient.invalidateQueries({
        queryKey: [...WORK_KEY, "activity", task.id],
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : "Comment failed", {
        type: "error",
      });
    } finally {
      setIsSending(false);
    }
  };

  const details: Array<[string, string]> = [
    ["Assigned to", personName(people.get(task.assignee_user_id ?? ""))],
    ["Assigned by", personName(people.get(task.assigned_by ?? ""))],
    ["Due", formatDue(task.due_date)],
    ["Priority", PRIORITY_LABELS[task.priority]],
    ["Review", task.review_required ? "Manager approval needed" : "Not needed"],
  ];

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <SheetHeader className="border-b p-4">
          <span
            className={cn(
              "w-fit rounded-full px-2 py-0.5 text-xs font-medium",
              STATUS_STYLES[task.status],
            )}
          >
            {STATUS_LABELS[task.status]}
          </span>
          <SheetTitle className="break-words pr-6 text-lg">
            {task.text || "Untitled task"}
          </SheetTitle>
          {task.description && (
            <SheetDescription className="whitespace-pre-wrap">
              {task.description}
            </SheetDescription>
          )}
        </SheetHeader>

        <div className="space-y-5 p-4">
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
            {details.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            {taskRecord(task) && (
              <>
                <dt className="text-muted-foreground">
                  {task.project_id ? "Project" : "Lead"}
                </dt>
                <dd className="min-w-0">
                  <TaskRecordLink task={task} />
                </dd>
              </>
            )}
            {task.hold_reason && (
              <>
                <dt className="text-muted-foreground">On hold</dt>
                <dd>{task.hold_reason}</dd>
              </>
            )}
          </dl>

          <div className="flex flex-wrap gap-2">
            {availableActions(task, viewerId).map((spec) => (
              <Button
                key={spec.action}
                variant={
                  spec.primary
                    ? "default"
                    : spec.action === "cancel"
                      ? "ghost"
                      : "outline"
                }
                className="h-10 sm:h-9"
                onClick={() => onAction(task, spec)}
              >
                {spec.label}
              </Button>
            ))}
          </div>

          <TaskChecklist task={task} />

          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <MessageSquare className="size-4" /> Activity
            </h3>
            {activity.isLoading ? (
              <LinesSkeleton label="Loading activity" />
            ) : (
              <ol className="space-y-3 border-l pl-4">
                {(activity.data ?? []).map((entry) => (
                  <li key={entry.id} className="text-sm">
                    <p>
                      <span className="font-medium">
                        {personName(people.get(entry.actor_user_id ?? ""))}
                      </span>{" "}
                      <span className="text-muted-foreground">
                        {describe(entry, people)}
                      </span>
                    </p>
                    {entry.comment && (
                      <p className="mt-1 whitespace-pre-wrap rounded-md bg-muted p-2">
                        {entry.comment}
                      </p>
                    )}
                    <time className="text-xs text-muted-foreground">
                      {new Date(entry.created_at).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ol>
            )}
            <form onSubmit={sendComment} className="flex items-end gap-2">
              <Textarea
                aria-label="Add a comment"
                rows={2}
                maxLength={2000}
                placeholder="Add a comment or update…"
                value={comment}
                onChange={(event) => setComment(event.target.value)}
              />
              <Button
                type="submit"
                size="icon"
                className="size-10 shrink-0"
                aria-label="Send comment"
                disabled={isSending || !comment.trim()}
              >
                <Send className="size-4" />
              </Button>
            </form>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
