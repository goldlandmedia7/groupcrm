import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useGetList } from "ra-core";
import type { Sale } from "../types";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import {
  fetchConversationParticipants,
  type ConversationParticipant,
} from "./chatApi";

export interface NamedParticipant extends ConversationParticipant {
  displayName: string;
  email?: string;
}

/**
 * Active participants of the given conversations with display names. RLS
 * only returns rows of conversations the caller takes part in.
 */
export function useConversationParticipants(
  conversationIds: number[],
  enabled = true,
): {
  participants: NamedParticipant[];
  isPending: boolean;
  error: unknown;
  refetch: () => void;
} {
  const ids = useMemo(
    () => [...new Set(conversationIds)].sort((a, b) => a - b),
    [conversationIds],
  );
  const isEnabled = enabled && ids.length > 0 && isSupabaseBackendAvailable();

  const {
    data: rows = [],
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: ["conversation_participants", ids],
    queryFn: () => fetchConversationParticipants(ids),
    enabled: isEnabled,
    meta: { persist: false },
  });

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const { data: profiles = [] } = useGetList<Sale>(
    "sales",
    {
      filter: { "user_id@in": `(${userIds.join(",")})` },
      pagination: { page: 1, perPage: userIds.length || 1 },
      sort: { field: "first_name", order: "ASC" },
    },
    { enabled: isEnabled && userIds.length > 0, meta: { persist: false } },
  );

  const participants = useMemo(() => {
    const byUser = new Map(profiles.map((p) => [p.user_id, p]));
    return rows.map((row) => {
      const profile = byUser.get(row.user_id);
      const name = profile
        ? `${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim()
        : "";
      return {
        ...row,
        displayName: name || profile?.email || "Team member",
        email: profile?.email,
      };
    });
  }, [rows, profiles]);

  return {
    participants,
    isPending: isEnabled && isPending,
    error,
    refetch: () => void refetch(),
  };
}
