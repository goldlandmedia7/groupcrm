export const TASK_STATUSES = [
  "todo",
  "in_progress",
  "on_hold",
  "awaiting_review",
  "done",
  "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export interface WorkTask {
  id: number;
  tenant_id: number | null;
  text: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  assignee_user_id: string | null;
  assigned_by: string | null;
  contact_id: number | null;
  project_id: number | null;
  deal_id: number | null;
  lead_id: number | null;
  review_required: boolean;
  hold_reason: string | null;
  review_comment: string | null;
  started_at: string | null;
  completed_at: string | null;
  recurrence_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface TaskActivity {
  id: number;
  task_id: number;
  actor_user_id: string | null;
  kind:
    | "created"
    | "assigned"
    | "status_changed"
    | "commented"
    | "due_changed"
    | "reviewed"
    | "checklist_added"
    | "checklist_done"
    | "checklist_reopened"
    | "checklist_removed";
  from_value: string | null;
  to_value: string | null;
  comment: string | null;
  created_at: string;
}

export interface TaskRecurrence {
  id: number;
  tenant_id: number;
  title: string;
  description: string | null;
  priority: TaskPriority;
  assignee_user_id: string;
  review_required: boolean;
  project_id: number | null;
  weekdays: number[];
  due_time: string;
  is_active: boolean;
  created_by: string | null;
}

export interface WorkReport {
  id: number;
  tenant_id: number;
  user_id: string;
  report_date: string;
  status: string;
  summary: string | null;
  blockers: string | null;
  plan_for_tomorrow: string | null;
  completed_task_ids: number[];
  submitted_at: string | null;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
}

export interface WorkPerson {
  user_id: string;
  first_name: string;
  last_name: string;
  department_name: string | null;
  manager_user_id: string | null;
}

export interface WorkNotification {
  id: string;
  notification_type: string;
  title: string;
  body: string | null;
  payload: {
    task_id?: number;
    report_id?: number;
    shift_id?: number;
    lead_id?: number;
    /** A lead on the Leads board (stored in the deals table). */
    deal_id?: number;
    call_id?: number;
    meeting_id?: number;
    project_id?: number;
    request_id?: number;
    /** A page to open, for daily reminder digests (checked against a fixed list). */
    path?: string;
  };
  read_at: string | null;
  created_at: string;
}

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  on_hold: "On hold",
  awaiting_review: "Awaiting review",
  done: "Done",
  cancelled: "Cancelled",
};

export const STATUS_STYLES: Record<TaskStatus, string> = {
  todo: "bg-muted text-muted-foreground",
  in_progress: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  on_hold: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  awaiting_review: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  done: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  cancelled: "bg-muted text-muted-foreground line-through",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: "text-muted-foreground",
  normal: "text-muted-foreground",
  high: "text-orange-600 dark:text-orange-400",
  urgent: "text-red-600 dark:text-red-400 font-semibold",
};

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const personName = (
  person: Pick<WorkPerson, "first_name" | "last_name"> | undefined,
): string =>
  person ? `${person.first_name} ${person.last_name}`.trim() : "Unknown";
