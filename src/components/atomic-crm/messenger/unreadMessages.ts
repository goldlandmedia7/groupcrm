import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";

export interface NotificationRow {
  conversation_id: number | null;
  notification_type: string;
}

/** Cache key shared by every view of the unread chat messages. */
export const unreadMessagesQueryKey = (userId: string | undefined) => [
  "chat-notifications",
  "unread",
  userId,
];

/** The signed-in person's unread chat-message alerts (RLS limits to them). */
export async function fetchUnreadMessageRows(
  userId: string,
): Promise<NotificationRow[]> {
  const { data, error } = await getSupabaseClient()
    .from("user_notifications")
    .select("conversation_id,notification_type")
    .eq("user_id", userId)
    .eq("notification_type", "message")
    .is("read_at", null)
    .limit(1000);
  if (error) throw error;
  return (data as NotificationRow[] | null) ?? [];
}
