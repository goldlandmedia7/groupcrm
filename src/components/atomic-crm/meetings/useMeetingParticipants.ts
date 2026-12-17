import { useGetList, type Identifier } from "ra-core";
import type { MeetingParticipantRecord, Sale } from "../types";

/** Host waiting-room refresh interval while a poll is requested. */
export const PARTICIPANT_POLL_MS = 3000;

export interface MeetingParticipantView extends MeetingParticipantRecord {
  displayName: string;
  isGuest: boolean;
}

interface UseMeetingParticipantsOptions {
  /** Poll for new requests (host panel open on a live meeting). */
  poll?: boolean;
  enabled?: boolean;
}

/**
 * Participants of one meeting, read from public.meeting_participants (RLS
 * decides which rows the caller sees). Internal attendees are labelled with
 * their sales profile name. Results are never persisted to localStorage:
 * they carry guest e-mail addresses.
 */
export function useMeetingParticipants(
  meetingId: Identifier | undefined,
  { poll = false, enabled = true }: UseMeetingParticipantsOptions = {},
) {
  const isEnabled = enabled && meetingId != null;
  const {
    data: rows = [],
    isPending,
    error,
    refetch,
  } = useGetList<MeetingParticipantRecord>(
    "meeting_participants",
    {
      filter: { meeting_id: meetingId },
      pagination: { page: 1, perPage: 200 },
      sort: { field: "requested_at", order: "ASC" },
    },
    {
      enabled: isEnabled,
      refetchInterval: isEnabled && poll ? PARTICIPANT_POLL_MS : false,
      meta: { persist: false },
    },
  );

  const userIds = [
    ...new Set(rows.map((row) => row.user_id).filter(Boolean)),
  ] as string[];
  const { data: profiles = [] } = useGetList<Sale>(
    "sales",
    {
      filter: { "user_id@in": `(${userIds.join(",")})` },
      pagination: { page: 1, perPage: userIds.length || 1 },
    },
    { enabled: isEnabled && userIds.length > 0, meta: { persist: false } },
  );

  const nameByUserId = new Map(
    profiles.map((sale) => [
      sale.user_id,
      `${sale.first_name ?? ""} ${sale.last_name ?? ""}`.trim() || sale.email,
    ]),
  );

  const participants: MeetingParticipantView[] = rows.map((row) => {
    const isGuest = row.role === "guest";
    return {
      ...row,
      isGuest,
      displayName: isGuest
        ? row.guest_name || "Guest"
        : (row.user_id && nameByUserId.get(row.user_id)) || "Team member",
    };
  });

  return {
    participants,
    waiting: participants.filter((p) => p.invite_status === "waiting"),
    isPending: isEnabled && isPending,
    error,
    refetch,
  };
}
