import { getSupabaseClient } from "../providers/supabase/supabase";
import type { TaskStatus } from "../work/workTypes";

export const OUTCOME_KINDS = ["action", "decision", "note"] as const;
export type OutcomeKind = (typeof OUTCOME_KINDS)[number];

export const OUTCOME_KIND_LABELS: Record<OutcomeKind, string> = {
  action: "Action item",
  decision: "Decision",
  note: "Note",
};

export const OUTCOME_TEXT_MAX = 1000;

/** The task an action item became, as far as the caller may see it. */
export interface OutcomeTask {
  id: number;
  status: TaskStatus;
  assignee_user_id: string | null;
  due_date: string | null;
}

export interface MeetingOutcome {
  id: number;
  meeting_id: number;
  kind: OutcomeKind;
  decision: string;
  created_by: string | null;
  created_at: string;
  task_id: number | null;
  task: OutcomeTask | null;
}

const fail = (error: { message?: string } | null, fallback: string): never => {
  throw new Error(error?.message || fallback);
};

export async function listOutcomes(
  meetingId: number | string,
): Promise<MeetingOutcome[]> {
  const { data, error } = await getSupabaseClient()
    .from("meeting_outcomes")
    .select(
      "id, meeting_id, kind, decision, created_by, created_at, task_id, task:tasks(id, status, assignee_user_id, due_date)",
    )
    .eq("meeting_id", meetingId)
    .order("created_at", { ascending: true });
  if (error) fail(error, "Could not load the meeting outcomes.");
  return (data ?? []) as unknown as MeetingOutcome[];
}

export async function addOutcome(
  meetingId: number | string,
  kind: OutcomeKind,
  text: string,
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("meeting_outcomes")
    .insert({ meeting_id: meetingId, kind, decision: text.trim() });
  if (error) fail(error, "Could not save the outcome.");
}

export async function deleteOutcome(outcomeId: number): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("meeting_outcomes")
    .delete()
    .eq("id", outcomeId);
  if (error) fail(error, "Could not remove the outcome.");
}

export async function createTaskFromOutcome(
  outcomeId: number,
  assigneeUserId: string,
  dueDate: string | null,
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_create_task_from_meeting_outcome",
    {
      _outcome_id: outcomeId,
      _assignee_user_id: assigneeUserId,
      _due_date: dueDate,
    },
  );
  if (error) fail(error, "Could not create the task.");
  return data as number;
}
