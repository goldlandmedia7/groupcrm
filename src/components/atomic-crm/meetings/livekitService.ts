import { getSupabaseClient } from "../providers/supabase/supabase";

export interface LiveKitConnectionInfo {
  url: string;
  room: string;
  token: string;
  expires_at: string;
  meeting_id: string | number;
}

export class LiveKitConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LiveKitConfigError";
  }
}

export function isSupabaseBackendAvailable(): boolean {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL &&
    import.meta.env.VITE_SB_PUBLISHABLE_KEY,
  );
}

/**
 * Requests a short-lived, room-scoped LiveKit JWT for an authenticated CRM user.
 * The room token is minted server-side by the authenticated Supabase Edge Function.
 */
export async function fetchMeetingLiveKitToken(
  meetingId: string | number,
): Promise<LiveKitConnectionInfo> {
  if (!isSupabaseBackendAvailable()) {
    throw new LiveKitConfigError(
      "Supabase is not configured. LiveKit room tokens must be issued by the server.",
    );
  }

  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();
  if (sessionError) {
    throw new LiveKitConfigError(
      `Could not verify the current session: ${sessionError.message}`,
    );
  }
  if (!sessionData.session) {
    throw new LiveKitConfigError(
      "Sign in before connecting to a LiveKit meeting.",
    );
  }

  const { data, error } =
    await supabase.functions.invoke<LiveKitConnectionInfo>("meeting-token", {
      method: "POST",
      body: { meeting_id: String(meetingId) },
    });
  if (error) {
    throw new LiveKitConfigError(
      `Could not obtain a LiveKit room token: ${error.message}`,
    );
  }
  if (!data?.token || !data.url || !data.room) {
    throw new LiveKitConfigError(
      "The meeting-token service returned incomplete LiveKit connection details.",
    );
  }
  return data;
}

/**
 * Host action to admit or decline a waiting guest participant.
 */
export async function admitOrDeclineGuest(
  meetingId: string | number,
  ticket: string,
  action: "admit" | "decline",
): Promise<void> {
  if (isSupabaseBackendAvailable()) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.functions.invoke("meeting-guest-admit", {
      method: "POST",
      body: {
        meeting_id: String(meetingId),
        ticket,
        action,
      },
    });
    if (error) {
      throw error;
    }
    return;
  }

  throw new LiveKitConfigError(
    "Supabase is not configured. Guest access cannot be updated.",
  );
}

/** Host-only LiveKit moderation action, enforced by the Edge Function. */
export async function moderateMeeting(
  meetingId: string | number,
  action: "remove_participant" | "end_room",
  participantIdentity?: string,
): Promise<void> {
  if (!isSupabaseBackendAvailable()) {
    throw new LiveKitConfigError("Supabase is not configured.");
  }
  const { error } = await getSupabaseClient().functions.invoke(
    "meeting-moderate",
    {
      method: "POST",
      body: {
        meeting_id: String(meetingId),
        action,
        participant_identity: participantIdentity,
      },
    },
  );
  if (error) throw error;
}

export interface GuestRequestResponse {
  meeting_id: string;
  meeting_title?: string;
  participant_id: string;
  ticket: string;
  status: "waiting" | "admitted";
  message: string;
  room?: string;
}

/**
 * Public (unauthenticated) guest join request by join_code or meeting_id.
 */
export async function submitGuestJoinRequest(params: {
  joinCode?: string;
  meetingId?: string;
  guestName: string;
  guestEmail?: string;
}): Promise<GuestRequestResponse> {
  if (!isSupabaseBackendAvailable()) {
    throw new LiveKitConfigError(
      "Supabase is not configured. Meeting guests cannot be admitted.",
    );
  }

  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SB_PUBLISHABLE_KEY;
  const res = await fetch(`${baseUrl}/functions/v1/meeting-guest-request`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
    },
    body: JSON.stringify({
      join_code: params.joinCode,
      meeting_id: params.meetingId,
      guest_name: params.guestName,
      guest_email: params.guestEmail,
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Guest request failed (${res.status}): ${await res.text()}`,
    );
  }
  return (await res.json()) as GuestRequestResponse;
}

export interface GuestTokenPollResponse {
  status: "waiting" | "admitted" | "declined";
  url?: string;
  room?: string;
  token?: string;
  expires_at?: string;
  message?: string;
}

/**
 * Polls for host admission and retrieves a restricted LiveKit JWT once admitted.
 */
export async function pollGuestLiveKitToken(
  meetingId: string,
  participantId: string,
): Promise<GuestTokenPollResponse> {
  if (!isSupabaseBackendAvailable()) {
    throw new LiveKitConfigError(
      "Supabase is not configured. Guest access cannot be checked.",
    );
  }

  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SB_PUBLISHABLE_KEY;
  const res = await fetch(`${baseUrl}/functions/v1/meeting-guest-token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
    },
    body: JSON.stringify({
      meeting_id: meetingId,
      participant_id: participantId,
    }),
  });
  if (res.status === 202) {
    return { status: "waiting", message: "Waiting for host admission" };
  }
  if (res.status === 403) {
    return { status: "declined", message: "Host declined admission" };
  }
  if (!res.ok) {
    throw new Error(
      `Guest token request failed (${res.status}): ${await res.text()}`,
    );
  }
  return (await res.json()) as GuestTokenPollResponse;
}
