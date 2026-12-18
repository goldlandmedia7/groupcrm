import { getSupabaseClient } from "../providers/supabase/supabase";
import type {
  TaskActivity,
  TaskPriority,
  TaskRecurrence,
  TaskStatus,
  WorkNotification,
  WorkPerson,
  WorkReport,
  WorkTask,
} from "./workTypes";

const TASK_COLUMNS =
  "id, tenant_id, text, description, status, priority, due_date, assignee_user_id, assigned_by, contact_id, project_id, deal_id, lead_id, review_required, hold_reason, review_comment, started_at, completed_at, recurrence_id, created_at, updated_at";

const fail = (error: { message?: string } | null, fallback: string): never => {
  throw new Error(error?.message || fallback);
};

export interface TaskQuery {
  tenantId: number | null;
  assigneeUserId?: string;
  projectId?: number;
  /** Only tasks still open, or finished within this many days. */
  recentDays?: number;
}

export async function listTasks(query: TaskQuery): Promise<WorkTask[]> {
  let request = getSupabaseClient()
    .from("tasks")
    .select(TASK_COLUMNS)
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(500);
  if (query.tenantId !== null)
    request = request.eq("tenant_id", query.tenantId);
  if (query.assigneeUserId)
    request = request.eq("assignee_user_id", query.assigneeUserId);
  if (query.projectId) request = request.eq("project_id", query.projectId);
  if (query.recentDays) {
    const since = new Date(
      Date.now() - query.recentDays * 86_400_000,
    ).toISOString();
    request = request.or(
      `status.in.(todo,in_progress,on_hold,awaiting_review),updated_at.gte.${since}`,
    );
  }
  const { data, error } = await request;
  if (error) fail(error, "Could not load tasks.");
  return (data ?? []) as WorkTask[];
}

export interface NewTask {
  tenantId: number;
  text: string;
  description: string;
  assigneeUserId: string;
  priority: TaskPriority;
  dueDate: string | null;
  reviewRequired: boolean;
  projectId: number | null;
}

export async function createTask(task: NewTask): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("tasks")
    .insert({
      tenant_id: task.tenantId,
      text: task.text.trim(),
      description: task.description.trim() || null,
      assignee_user_id: task.assigneeUserId,
      priority: task.priority,
      due_date: task.dueDate,
      review_required: task.reviewRequired,
      project_id: task.projectId,
      type: "None",
    });
  if (error) fail(error, "Could not create the task.");
}

export interface StatusChange {
  status: TaskStatus;
  holdReason?: string;
  reviewComment?: string;
}

export async function changeTaskStatus(
  taskId: number,
  change: StatusChange,
): Promise<WorkTask> {
  const { data, error } = await getSupabaseClient()
    .from("tasks")
    .update({
      status: change.status,
      ...(change.holdReason !== undefined && {
        hold_reason: change.holdReason,
      }),
      ...(change.reviewComment !== undefined && {
        review_comment: change.reviewComment,
      }),
    })
    .eq("id", taskId)
    .select(TASK_COLUMNS)
    .single();
  if (error) fail(error, "Could not update the task.");
  return data as WorkTask;
}

export async function updateTaskDetails(
  taskId: number,
  details: Partial<
    Pick<WorkTask, "assignee_user_id" | "due_date" | "priority" | "text">
  >,
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("tasks")
    .update(details)
    .eq("id", taskId);
  if (error) fail(error, "Could not update the task.");
}

export async function listTaskActivity(
  taskId: number,
): Promise<TaskActivity[]> {
  const { data, error } = await getSupabaseClient()
    .from("task_activity")
    .select(
      "id, task_id, actor_user_id, kind, from_value, to_value, comment, created_at",
    )
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });
  if (error) fail(error, "Could not load the task history.");
  return (data ?? []) as TaskActivity[];
}

export async function addTaskComment(
  taskId: number,
  comment: string,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc("crm_add_task_comment", {
    _task_id: taskId,
    _comment: comment,
  });
  if (error) fail(error, "Could not add the comment.");
}

/** People the caller may assign tasks to in a company. */
export async function listAssignablePeople(
  tenantId: number,
): Promise<WorkPerson[]> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_assignable_users",
    { _tenant_id: tenantId, _permission_key: "tasks.create" },
  );
  if (error) fail(error, "Could not load people.");
  return (data ?? []) as WorkPerson[];
}

/** Display names of colleagues (for "assigned by" and activity lines). */
export async function listPeopleNames(): Promise<WorkPerson[]> {
  const { data, error } = await getSupabaseClient()
    .from("sales")
    .select("user_id, first_name, last_name")
    .not("user_id", "is", null)
    .limit(1000);
  if (error) fail(error, "Could not load names.");
  return (data ?? []).map((row) => ({
    ...(row as Pick<WorkPerson, "user_id" | "first_name" | "last_name">),
    department_name: null,
    manager_user_id: null,
  }));
}

export async function generateRecurringTasks(tenantId: number): Promise<void> {
  const { error } = await getSupabaseClient().rpc(
    "crm_generate_recurring_tasks",
    { _tenant_id: tenantId },
  );
  if (error) fail(error, "Could not create today's recurring tasks.");
}

export async function listRecurrences(
  tenantId: number | null,
): Promise<TaskRecurrence[]> {
  let request = getSupabaseClient()
    .from("task_recurrences")
    .select(
      "id, tenant_id, title, description, priority, assignee_user_id, review_required, project_id, weekdays, due_time, is_active, created_by",
    )
    .order("title");
  if (tenantId !== null) request = request.eq("tenant_id", tenantId);
  const { data, error } = await request;
  if (error) fail(error, "Could not load recurring tasks.");
  return (data ?? []) as TaskRecurrence[];
}

export async function createRecurrence(
  recurrence: Omit<TaskRecurrence, "id" | "is_active" | "created_by">,
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("task_recurrences")
    .insert(recurrence);
  if (error) fail(error, "Could not save the recurring task.");
}

export async function setRecurrenceActive(
  id: number,
  isActive: boolean,
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("task_recurrences")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) fail(error, "Could not update the recurring task.");
}

export async function deleteRecurrence(id: number): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("task_recurrences")
    .delete()
    .eq("id", id);
  if (error) fail(error, "Could not delete the recurring task.");
}

export async function listReports(
  tenantId: number | null,
  reportDate: string,
): Promise<WorkReport[]> {
  let request = getSupabaseClient()
    .from("daily_reports")
    .select(
      "id, tenant_id, user_id, report_date, status, summary, blockers, plan_for_tomorrow, completed_task_ids, submitted_at, acknowledged_by, acknowledged_at",
    )
    .eq("report_date", reportDate)
    .order("submitted_at", { ascending: false });
  if (tenantId !== null) request = request.eq("tenant_id", tenantId);
  const { data, error } = await request;
  if (error) fail(error, "Could not load reports.");
  return (data ?? []) as WorkReport[];
}

export async function submitDailyReport(input: {
  tenantId: number;
  summary: string;
  blockers: string;
  planForTomorrow: string;
}): Promise<void> {
  const { error } = await getSupabaseClient().rpc("crm_submit_daily_report", {
    _tenant_id: input.tenantId,
    _summary: input.summary,
    _blockers: input.blockers,
    _plan_for_tomorrow: input.planForTomorrow,
  });
  if (error) fail(error, "Could not submit the report.");
}

export async function acknowledgeReport(reportId: number): Promise<void> {
  const { error } = await getSupabaseClient().rpc("crm_ack_daily_report", {
    _report_id: reportId,
  });
  if (error) fail(error, "Could not acknowledge the report.");
}

/** The caller's own work notifications (chat messages are handled elsewhere). */
export async function listWorkNotifications(
  userId: string,
): Promise<WorkNotification[]> {
  const { data, error } = await getSupabaseClient()
    .from("user_notifications")
    .select("id, notification_type, title, body, payload, read_at, created_at")
    .eq("user_id", userId)
    .not("notification_type", "in", "(message,conversation_added)")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) fail(error, "Could not load notifications.");
  return (data ?? []) as WorkNotification[];
}

export async function markNotificationsRead(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await getSupabaseClient()
    .from("user_notifications")
    .update({ read_at: new Date().toISOString() })
    .in("id", ids);
  if (error) fail(error, "Could not mark notifications as read.");
}
