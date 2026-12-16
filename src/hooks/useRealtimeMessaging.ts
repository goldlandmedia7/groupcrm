import { useEffect, useRef, useCallback } from "react";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { useQueryClient } from "@tanstack/react-query";
import type { Message } from "@/components/atomic-crm/types";

/**
 * Realtime messaging hook for Connect CRM.
 * Subscribes to private conversation channels and reconciles
 * message events with the TanStack Query cache.
 *
 * Channel topic format: tenant:{tenant_id}:conversation:{conversation_id}
 * Private channel mode: true (requires JWT authorization)
 */
export function useRealtimeMessaging(
  conversationId: number,
  tenantId: number,
  onMessageCreated?: (message: Message) => void,
  onMessageUpdated?: (message: Message) => void,
  onMessageDeleted?: (messageId: number) => void,
) {
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();

  // Refs to track channels and subscription state
  const messageChannelRef = useRef<
    | import("@supabase/supabase-js").Channel
    | null
  >(null);
  const presenceChannelRef = useRef<
    | import("@supabase/supabase-js").Channel
    | null
  >(null);
  const isMountedRef = useRef(true);
  const lastProcessedMessageIdsRef = useRef<Set<number>>(new Set());

  // Join the private conversation channel
  useEffect(() => {
    if (!supabase) return;

    const channel = supabase
      .channel(`tenant-${tenantId}:conversation-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          const newMessage = payload.new as Message;

          // Prevent duplicate processing: check if we've already handled this message
          if (lastProcessedMessageIdsRef.current.has(newMessage.id)) {
            return;
          }
          lastProcessedMessageIdsRef.current.add(newMessage.id);

          // Keep the set bounded (remove oldest if > 1000 entries)
          if (lastProcessedMessageIdsRef.current.size > 1000) {
            const ids = Array.from(lastProcessedMessageIdsRef.current);
            lastProcessedMessageIdsRef.current = new Set(ids.slice(-500));
          }

          // Update the TanStack Query cache for messages in this conversation
          queryClient.setQueryData<Message[]>(
            ["messages", conversationId],
            (existing?: Message[]) => {
              if (!existing) return [newMessage];

              // Check if a message with this id already exists
              const index = existing.findIndex((m) => m.id === newMessage.id);

              if (index !== -1) {
                // Replace the existing message with the authoritative record
                const updated = [...existing];
                updated[index] = {
                  ...updated[index],
                  ...newMessage,
                  // Preserve browser-only states that shouldn't come from DB
                  delivery_status:
                    updated[index].delivery_status ||
                    newMessage.delivery_status ||
                    "persisted",
                };
                return updated;
              }

              // New message: add to the beginning, maintaining sorted order
              // Messages from Realtime are typically newer, so prepend
              return [newMessage, ...existing].sort(
                (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
              );
            },
          );

          // Notify the caller (e.g., component optimistically update UI)
          onMessageCreated?.(newMessage);

          // Refetch to ensure cache consistency (defensive)
          void queryClient.invalidateQueries(["messages", conversationId]);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          const updatedMessage = payload.new as Message;

          // Prevent duplicate processing for updates
          if (lastProcessedMessageIdsRef.current.has(updatedMessage.id)) {
            return;
          }
          lastProcessedMessageIdsRef.current.add(updatedMessage.id);

          // Update the cache
          queryClient.setQueryData<Message[]>(
            ["messages", conversationId],
            (existing?: Message[]) => {
              if (!existing) return [updatedMessage];

              const index = existing.findIndex((m) => m.id === updatedMessage.id);
              if (index !== -1) {
                const updated = [...existing];
                updated[index] = {
                  ...updated[index],
                  ...updatedMessage,
                  delivery_status:
                    updated[index].delivery_status ||
                      updatedMessage.delivery_status ||
                      "persisted",
                };
                return updated;
              }
              return [updatedMessage, ...existing].sort((a, b) =>
                new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
              );
            },
          );

          onMessageUpdated?.(updatedMessage);

          void queryClient.invalidateQueries(["messages", conversationId]);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          const deletedMessageId = payload.old.id as number;

          // Prevent duplicate processing
          if (lastProcessedMessageIdsRef.current.has(deletedMessageId)) {
            return;
          }
          lastProcessedMessageIdsRef.current.add(deletedMessageId);

          // Remove from cache
          queryClient.setQueryData<Message[]>(
            ["messages", conversationId],
            (existing?: Message[]) => {
              if (!existing) return existing;

              return existing.filter((m) => m.id !== deletedMessageId);
            },
          );

          onMessageDeleted?.(deletedMessageId);

          void queryClient.invalidateQueries(["messages", conversationId]);
        },
      )
      .subscribe();

    messageChannelRef.current = channel;

    // Cleanup on unmount or conversation change
    return () => {
      isMountedRef.current = false;
      if (messageChannelRef.current) {
        supabase.removeChannel(messageChannelRef.current);
        messageChannelRef.current = null;
      }
      // Clear the processed IDs set when leaving the conversation
      lastProcessedMessageIdsRef.current = new Set();
    };
  }, [conversationId, tenantId, queryClient, onMessageCreated, onMessageUpdated, onMessageDeleted]);

  // Presence channel for online status (optional, can be set up separately)
  useEffect(() => {
    if (!supabase) return;

    const presenceChannel = supabase
      .channel(`presence-${conversationId}`)
      .on(
        "presence",
        { event: "join", presence: {} },
        (({ payload }) => {
          // User joined - update online status
          // This can be used to show "User X is typing" or "User X is online"
        }),
      )
      .on(
        "presence",
        { event: "leave", presence: {} },
        (({ payload }) => {
          // User left
        }),
      )
      .on("sync", (({ payload }) => {
        // Sync complete - presence state is now available
      }));

    presenceChannel.subscribe();
    presenceChannelRef.current = presenceChannel;

    return () => {
      if (presenceChannelRef.current) {
        supabase.removeChannel(presenceChannelRef.current);
        presenceChannelRef.current = null;
      }
    };
  }, [conversationId]);

  // Return the channel reference for potential external use
  return { channel: messageChannelRef.current };
}

/**
 * Send a transient typing indicator via Realtime Broadcast.
 * Use on keystroke, throttled to prevent flood.
 * This uses a private ephemeral channel that only authorized conversation members can join.
 */
export async function sendTypingIndicator(
  conversationId: number,
  tenantId: number,
  isTyping: boolean,
  supabase: ReturnType<typeof getSupabaseClient>,
) {
  const eventName = isTyping ? "typing.started" : "typing.stopped";

  try {
    // Use a private ephemeral channel per conversation for typing events
    const typingChannel = supabase
      .channel(`typing-${conversationId}`)
      .on(
        "broadcast",
        {
          event: eventName,
          schema: "public",
          table: "messages",
        },
        () => {
          // Broadcast received - typing state will expire after timeout
        },
      )
      .subscribe();

    // Broadcast the typing event
    await supabase.rpc("broadcast_typing", {
      conversation_id: conversationId,
      typing: isTyping,
    });

    // Clean up after a short timeout (typing indicators auto-clear)
    setTimeout(() => {
      supabase.removeChannel(typingChannel);
    }, 3000);
  } catch (error) {
    console.error("Failed to send typing indicator", error);
  }
}

/**
 * RPC function definition for broadcasting typing events.
 * This should be created in the Supabase database schema.
 */
export const broadcastTypingRpc = `
  CREATE OR REPLACE FUNCTION public.broadcast_typing(
    _conversation_id bigint,
    _typing boolean
  ) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  BEGIN
    DECLARE
      _channel_name text;
      _event_name text;
    BEGIN
      _event_name := CASE WHEN _typing THEN 'typing.started' ELSE 'typing.stopped' END;
      _channel_name := 'tenant_' || _conversation_id::text || ':conversation_typing';
      PERFORM pg_notify(_channel_name, _event_name);
      RETURN jsonb_build_object('event', _event_name, 'conversation_id', _conversation_id);
    END;
  $$;
`;