import { getSupabaseClient } from "../providers/supabase/supabase";

/** One step of a task's checklist. */
export interface ChecklistItem {
  id: number;
  task_id: number;
  title: string;
  is_done: boolean;
  position: number;
  done_by: string | null;
  done_at: string | null;
}

/** How many steps a task has and how many are ticked. */
export interface ChecklistProgress {
  task_id: number;
  total: number;
  done: number;
}

export const CHECKLIST_TITLE_MAX = 200;

const fail = (error: { message?: string } | null, fallback: string): never => {
  throw new Error(error?.message || fallback);
};

export async function listChecklist(taskId: number): Promise<ChecklistItem[]> {
  const { data, error } = await getSupabaseClient()
    .from("task_checklist_items")
    .select("id, task_id, title, is_done, position, done_by, done_at")
    .eq("task_id", taskId)
    .order("position", { ascending: true })
    .order("id", { ascending: true });
  if (error) fail(error, "Could not load the checklist.");
  return (data ?? []) as ChecklistItem[];
}

/** Progress of every checklist the caller can see, keyed by task id. */
export async function listChecklistProgress(): Promise<
  Map<number, ChecklistProgress>
> {
  const { data, error } = await getSupabaseClient()
    .from("task_checklist_progress")
    .select("task_id, total, done");
  if (error) fail(error, "Could not load checklist progress.");
  return new Map(
    ((data ?? []) as ChecklistProgress[]).map((row) => [row.task_id, row]),
  );
}

export async function addChecklistItem(
  taskId: number,
  title: string,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc(
    "crm_add_task_checklist_item",
    { _task_id: taskId, _title: title.trim() },
  );
  if (error) fail(error, "Could not add the step.");
}

export async function setChecklistItemDone(
  itemId: number,
  isDone: boolean,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc(
    "crm_set_task_checklist_item_done",
    { _item_id: itemId, _is_done: isDone },
  );
  if (error) fail(error, "Could not update the step.");
}

export async function deleteChecklistItem(itemId: number): Promise<void> {
  const { error } = await getSupabaseClient().rpc(
    "crm_delete_task_checklist_item",
    { _item_id: itemId },
  );
  if (error) fail(error, "Could not remove the step.");
}
