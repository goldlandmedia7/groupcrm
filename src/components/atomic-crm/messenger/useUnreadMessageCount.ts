import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import {
  fetchUnreadMessageRows,
  unreadMessagesQueryKey,
} from "./unreadMessages";

/**
 * Total unread chat messages for the signed-in person, kept live on every
 * page so the menu can show a badge outside the Messages screen. Shares its
 * cache with the Messages page, so both never disagree or fetch twice.
 */
export function useUnreadMessageCount(userId: string | undefined): number {
  const queryClient = useQueryClient();
  const isEnabled = Boolean(userId) && isSupabaseBackendAvailable();
  const queryKey = useMemo(() => unreadMessagesQueryKey(userId), [userId]);

  const { data: rows = [] } = useQuery({
    queryKey,
    enabled: isEnabled,
    meta: { persist: false },
    queryFn: () => fetchUnreadMessageRows(userId as string),
  });

  useEffect(() => {
    if (!isEnabled) return;
    const supabase = getSupabaseClient();
    const refresh = () => void queryClient.invalidateQueries({ queryKey });
    const channel = supabase
      .channel(`unread-messages:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_notifications",
          filter: `user_id=eq.${userId}`,
        },
        refresh,
      )
      // Catch up on anything missed while the connection was down.
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refresh();
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isEnabled, userId, queryClient, queryKey]);

  return rows.length;
}
