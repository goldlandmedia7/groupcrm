import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import type { Identifier } from "ra-core";

/** A lead (deals) or a project: the records that have a discussion. */
export type DiscussionRecordType = "deal" | "project";

export interface DiscussionMessage {
  id: number;
  body: string | null;
  sender_name: string | null;
  created_at: string;
  deleted_at?: string | null;
}

export interface RecordDiscussionSummary {
  conversationId: number;
  /** Null when the person is not a member yet (messages are members-only). */
  latestMessages: DiscussionMessage[] | null;
}

const LINK_COLUMN: Record<DiscussionRecordType, string> = {
  deal: "discussion_deal_id",
  project: "discussion_project_id",
};

/** Messages people can act on, instead of database wording. */
const friendlyError = (message: string | undefined): string => {
  if (!message) return "Could not open the discussion. Please try again.";
  if (/record not found/i.test(message)) {
    return "This record is not available to you.";
  }
  return message;
};

/**
 * Opens the record's discussion, creating it on first use. The database checks
 * that the person can see the record and adds them as a member.
 */
export async function openRecordDiscussion(
  recordType: DiscussionRecordType,
  recordId: Identifier,
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_open_record_discussion",
    { _record_type: recordType, _record_id: Number(recordId) },
  );
  if (error || typeof data !== "number") {
    throw new Error(friendlyError(error?.message));
  }
  return data;
}

export const DISCUSSION_PREVIEW_SIZE = 3;

/**
 * The record's discussion and its latest messages, or null when nobody has
 * started one. RLS returns no messages to someone who is not a member.
 */
export async function fetchRecordDiscussion(
  recordType: DiscussionRecordType,
  recordId: Identifier,
): Promise<RecordDiscussionSummary | null> {
  const supabase = getSupabaseClient();
  const { data: conversation, error } = await supabase
    .from("conversations")
    .select("id")
    .eq(LINK_COLUMN[recordType], Number(recordId))
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!conversation) return null;

  const { data: membership } = await supabase
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", conversation.id)
    .is("left_at", null)
    .eq("user_id", (await supabase.auth.getUser()).data.user?.id ?? "")
    .maybeSingle();
  if (!membership) {
    return { conversationId: conversation.id, latestMessages: null };
  }

  const { data: messages, error: messagesError } = await supabase
    .from("messages")
    .select("id, body, sender_name, created_at, deleted_at")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: false })
    .limit(DISCUSSION_PREVIEW_SIZE);
  if (messagesError) throw new Error(messagesError.message);
  return {
    conversationId: conversation.id,
    latestMessages: (messages ?? []) as DiscussionMessage[],
  };
}

export const recordDiscussionQueryKey = (
  recordType: DiscussionRecordType,
  recordId: Identifier,
) => ["record-discussion", recordType, String(recordId)] as const;
