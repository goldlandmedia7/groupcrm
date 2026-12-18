import type { StatusChange } from "./workApi";
import type { WorkTask } from "./workTypes";

export type TaskAction =
  | "start"
  | "hold"
  | "resume"
  | "done"
  | "approve"
  | "send_back"
  | "cancel"
  | "reopen";

export interface ActionSpec {
  action: TaskAction;
  label: string;
  /** Text the person must give before the change is sent. */
  needs?: { title: string; label: string; placeholder: string };
  primary?: boolean;
}

const isAssigneeOnly = (task: WorkTask, viewerId: string | undefined) =>
  viewerId !== undefined &&
  task.assignee_user_id === viewerId &&
  task.assigned_by !== viewerId;

/** The workflow steps this viewer may take on the task right now. */
export function availableActions(
  task: WorkTask,
  viewerId: string | undefined,
): ActionSpec[] {
  const isAssignee =
    viewerId !== undefined && task.assignee_user_id === viewerId;
  const assigneeOnly = isAssigneeOnly(task, viewerId);
  const actions: ActionSpec[] = [];

  if (task.status === "awaiting_review") {
    if (!assigneeOnly) {
      actions.push({ action: "approve", label: "Approve", primary: true });
      actions.push({
        action: "send_back",
        label: "Send back",
        needs: {
          title: "Send back for changes",
          label: "What needs to change?",
          placeholder: "e.g. Add the VAT line to the quotation",
        },
      });
    }
    return actions;
  }
  if (task.status === "done" || task.status === "cancelled") {
    if (!assigneeOnly || task.status === "done") {
      actions.push({ action: "reopen", label: "Reopen" });
    }
    return actions;
  }

  if (isAssignee || !assigneeOnly) {
    if (task.status === "todo") {
      actions.push({ action: "start", label: "Start", primary: true });
    }
    if (task.status === "on_hold") {
      actions.push({ action: "resume", label: "Resume", primary: true });
    }
    if (task.status !== "on_hold") {
      actions.push({
        action: "hold",
        label: "Hold",
        needs: {
          title: "Put task on hold",
          label: "Why is it on hold?",
          placeholder: "e.g. Waiting for client drawings",
        },
      });
    }
    actions.push({
      action: "done",
      label:
        task.review_required && assigneeOnly ? "Submit for review" : "Done",
      primary: task.status === "in_progress",
    });
  }
  if (!assigneeOnly) {
    actions.push({ action: "cancel", label: "Cancel task" });
  }
  return actions;
}

/** Turns an action (and any reason given) into the status change to send. */
export function toStatusChange(action: TaskAction, text = ""): StatusChange {
  switch (action) {
    case "start":
    case "resume":
      return { status: "in_progress" };
    case "hold":
      return { status: "on_hold", holdReason: text };
    case "done":
    case "approve":
      return { status: "done" };
    case "send_back":
      return { status: "in_progress", reviewComment: text };
    case "cancel":
      return { status: "cancelled" };
    case "reopen":
      return { status: "todo" };
  }
}
