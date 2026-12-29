import { useEffect } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { isSupabaseBackendAvailable } from "@/components/atomic-crm/meetings/livekitService";
import type { Message } from "@/components/atomic-crm/types";

/**
 * Subscribes to Supabase private Broadcast channel `conversation:{conversationId}`
 * for `message.created` events and reconciles incoming messages into TanStack Query.
 * `message.updated` (edit, deletion, reaction) carries only an id: messages reload.
 */
export function useRealtimeMessaging(
  conversationId: number | null | undefined,
  onMessageCreated?: (message: Message) => void,
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!conversationId || !isSupabaseBackendAvailable()) return;

    const supabase = getSupabaseClient();
    const channel: RealtimeChannel = supabase.channel(
      `conversation:${conversationId}`,
      {
        config: {
          private: true,
        },
      },
    );

    channel
      .on("broadcast", { event: "message.created" }, ({ payload }) => {
        const newMessage = (payload as { message?: Message } | undefined)
          ?.message;
        if (!newMessage) return;

        void queryClient.invalidateQueries({
          queryKey: ["messages", "getList"],
        });
        onMessageCreated?.(newMessage);
      })
      .on("broadcast", { event: "message.updated" }, () => {
        void queryClient.invalidateQueries({
          queryKey: ["messages", "getList"],
        });
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void queryClient.invalidateQueries({
            queryKey: ["messages", "getList"],
          });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, onMessageCreated, queryClient]);
}
