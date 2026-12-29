import { ATTACHMENTS_BUCKET } from "../providers/commons/attachments";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import type { Conversation, MessageReaction } from "../types";

/**
 * Chat writes go through SECURITY DEFINER functions that check membership
 * and permissions on the server: RLS refuses direct inserts into
 * conversations and conversation_participants.
 */

export type ConversationType = Conversation["type"];

export interface ConversationParticipant {
  conversation_id: number;
  user_id: string;
  participant_role: "owner" | "admin" | "member";
  joined_at: string;
}

export class ChatError extends Error {}

function toChatError(
  error: { message?: string } | null,
  fallback: string,
): ChatError {
  return new ChatError(error?.message || fallback);
}

export interface CreateConversationInput {
  tenantId: number;
  type: Exclude<ConversationType, "issue" | "lead">;
  name?: string;
  participantIds: string[];
  description?: string;
  projectId?: string;
  projectName?: string;
}

export async function createConversation(
  input: CreateConversationInput,
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_create_conversation",
    {
      _tenant_id: input.tenantId,
      _type: input.type,
      _name: input.name ?? null,
      _participant_ids: input.participantIds,
      _description: input.description ?? null,
      _project_id: input.projectId ?? null,
      _project_name: input.projectName ?? null,
    },
  );
  if (error || data == null) {
    throw toChatError(error, "The conversation could not be created.");
  }
  return Number(data);
}

/** Returns the user ids actually added; ineligible ids are skipped. */
export async function addConversationParticipants(
  conversationId: number,
  userIds: string[],
): Promise<string[]> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_add_conversation_participants",
    { _conversation_id: conversationId, _participant_ids: userIds },
  );
  if (error) throw toChatError(error, "Members could not be added.");
  return (data as string[] | null) ?? [];
}

/**
 * Whether the signed-in person may add and remove members (the server's
 * rule: admins, owners, holders of conversations.manage, and for a lead or
 * project discussion anyone who may edit that record).
 */
export async function canManageConversationMembers(
  conversationId: number,
): Promise<boolean> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_can_manage_conversation_members",
    { _conversation_id: conversationId },
  );
  if (error) throw toChatError(error, "Could not check your access.");
  return data === true;
}

export async function removeConversationParticipant(
  conversationId: number,
  userId: string,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc(
    "crm_remove_conversation_participant",
    { _conversation_id: conversationId, _user_id: userId },
  );
  if (error) throw toChatError(error, "The member could not be removed.");
}

export async function toggleMessageReaction(
  messageId: number,
  emoji: string,
): Promise<MessageReaction[]> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_toggle_message_reaction",
    { _message_id: messageId, _emoji: emoji },
  );
  if (error) throw toChatError(error, "The reaction could not be saved.");
  return (data as MessageReaction[] | null) ?? [];
}

export async function editMessage(
  messageId: number,
  body: string,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc("crm_edit_message", {
    _message_id: messageId,
    _body: body,
  });
  if (error) throw toChatError(error, "The message could not be edited.");
}

/** Removes the message's text and files; a placeholder stays in the chat. */
export async function deleteMessage(messageId: number): Promise<void> {
  const { error } = await getSupabaseClient().rpc("crm_delete_message", {
    _message_id: messageId,
  });
  if (error) throw toChatError(error, "The message could not be deleted.");
}

/** A link to a chat file that works for one hour. */
export async function signAttachment(path: string): Promise<string> {
  const { data, error } = await getSupabaseClient()
    .storage.from(ATTACHMENTS_BUCKET)
    .createSignedUrl(path, 3600);
  if (error) throw new Error("The photo could not be loaded.");
  return data.signedUrl;
}

export async function fetchConversationParticipants(
  conversationIds: number[],
): Promise<ConversationParticipant[]> {
  if (conversationIds.length === 0) return [];
  const { data, error } = await getSupabaseClient()
    .from("conversation_participants")
    .select("conversation_id,user_id,participant_role,joined_at")
    .in("conversation_id", conversationIds)
    .is("left_at", null);
  if (error) throw toChatError(error, "Members could not be loaded.");
  return (data as ConversationParticipant[] | null) ?? [];
}

/** Marks the caller's message notifications for a conversation as read. */
export async function markConversationRead(
  conversationId: number,
  userId: string,
): Promise<void> {
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();
  await Promise.all([
    supabase
      .from("user_notifications")
      .update({ read_at: now })
      .eq("user_id", userId)
      .eq("conversation_id", conversationId)
      .is("read_at", null),
    supabase.from("conversation_reads").upsert(
      {
        conversation_id: conversationId,
        user_id: userId,
        last_read_at: now,
        updated_at: now,
      },
      { onConflict: "conversation_id,user_id" },
    ),
  ]);
}
