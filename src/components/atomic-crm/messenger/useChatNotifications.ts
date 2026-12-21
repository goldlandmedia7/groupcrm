import { useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import {
  fetchUnreadMessageRows,
  unreadMessagesQueryKey,
  type NotificationRow,
} from "./unreadMessages";

interface UseChatNotificationsOptions {
  /** Called when the user is added to a conversation (new chat to list). */
  onConversationAdded: () => void;
  /** Called on any new message notification (other conversations). */
  onMessage: () => void;
}

/**
 * Unread message counts per conversation, kept live from the user's own
 * notification rows (written by the database for every message to a
 * participant). RLS limits both the query and the realtime events to
 * the signed-in user's rows.
 */
export function useChatNotifications(
  userId: string | undefined,
  { onConversationAdded, onMessage }: UseChatNotificationsOptions,
): Map<number, number> {
  const queryClient = useQueryClient();
  const isEnabled = Boolean(userId) && isSupabaseBackendAvailable();
  const queryKey = useMemo(() => unreadMessagesQueryKey(userId), [userId]);

  const { data: unreadRows = [] } = useQuery({
    queryKey,
    enabled: isEnabled,
    meta: { persist: false },
    queryFn: () => fetchUnreadMessageRows(userId as string),
  });

  const callbacksRef = useRef({ onConversationAdded, onMessage });
  callbacksRef.current = { onConversationAdded, onMessage };

  useEffect(() => {
    if (!isEnabled) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`chat-notifications:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_notifications",
          filter: `user_id=eq.${userId}`,
        },
        (change) => {
          void queryClient.invalidateQueries({ queryKey });
          const row = change.new as Partial<NotificationRow> | undefined;
          if (change.eventType !== "INSERT") return;
          if (row?.notification_type === "conversation_added") {
            callbacksRef.current.onConversationAdded();
          } else if (row?.notification_type === "message") {
            callbacksRef.current.onMessage();
          }
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isEnabled, userId, queryClient, queryKey]);

  return useMemo(() => {
    const counts = new Map<number, number>();
    for (const row of unreadRows) {
      if (row.conversation_id == null) continue;
      counts.set(
        row.conversation_id,
        (counts.get(row.conversation_id) ?? 0) + 1,
      );
    }
    return counts;
  }, [unreadRows]);
}
