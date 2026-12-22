import { getSupabaseClient } from "../providers/supabase/supabase";
import {
  HISTORY_SOURCE,
  type HistoryEvent,
  type HistoryKind,
  type HistoryNames,
} from "./historyFormat";

/** Most recent first; older changes beyond this are left out. */
export const HISTORY_LIMIT = 200;

/**
 * A record's change history. The database returns only events of records the
 * signed-in person can open, so this needs no permission check of its own.
 */
export async function listRecordHistory(
  kind: HistoryKind,
  recordId: number,
): Promise<HistoryEvent[]> {
  const source = HISTORY_SOURCE[kind];
  const { data, error } = await getSupabaseClient()
    .from("user_access_audit_events")
    .select("id, created_at, actor_user_id, action, details")
    .like("action", source.actionLike)
    .eq(`details->>${source.idKey}`, String(recordId))
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  if (error) throw new Error(error.message || "Could not load the history.");
  return (data ?? []) as HistoryEvent[];
}

/** Names of everyone, by auth user id and by sales id. */
export async function listHistoryNames(): Promise<HistoryNames> {
  const { data, error } = await getSupabaseClient()
    .from("sales")
    .select("id, user_id, first_name, last_name")
    .limit(1000);
  if (error) throw new Error(error.message || "Could not load names.");
  const byUserId = new Map<string, string>();
  const bySalesId = new Map<number, string>();
  for (const row of (data ?? []) as Array<{
    id: number;
    user_id: string | null;
    first_name: string | null;
    last_name: string | null;
  }>) {
    const name = [row.first_name, row.last_name].filter(Boolean).join(" ");
    if (!name) continue;
    bySalesId.set(row.id, name);
    if (row.user_id) byUserId.set(row.user_id, name);
  }
  return { byUserId, bySalesId };
}
