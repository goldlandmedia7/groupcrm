import { FunctionsHttpError } from "@supabase/supabase-js";
import { getSupabaseClient } from "../providers/supabase/supabase";
import type { MeetingInviteStatus } from "../types";
import { MEETING_BRAND } from "./meetingBrand";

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

/**
 * A meeting Edge Function refused the request. `status` is the
 * machine-readable reason the server returned (for example "waiting",
 * "declined", "not_invited"), `httpStatus` the HTTP code.
 */
export class MeetingAccessError extends Error {
  readonly status?: string;
  readonly httpStatus?: number;

  constructor(message: string, status?: string, httpStatus?: number) {
    super(message);
    this.name = "MeetingAccessError";
    this.status = status;
    this.httpStatus = httpStatus;
  }
}

export function isSupabaseBackendAvailable(): boolean {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL &&
    import.meta.env.VITE_SB_PUBLISHABLE_KEY,
  );
}

function assertBackend(action: string): void {
  if (!isSupabaseBackendAvailable()) {
    throw new LiveKitConfigError(`Supabase is not configured. ${action}`);
  }
}

async function readErrorBody(
  response: Response,
): Promise<{ status?: string; message?: string }> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object") {
      const { status, message } = body as Record<string, unknown>;
      return {
        status: typeof status === "string" ? status : undefined,
        message: typeof message === "string" ? message : undefined,
      };
    }
  } catch {
    // Non-JSON error body: fall through to the generic message.
  }
  return {};
}

/** Invokes an authenticated meeting function and normalizes its errors. */
async function invokeMeetingFunction<T>(
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await getSupabaseClient().functions.invoke<T>(name, {
    method: "POST",
    body,
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response;
      const details = await readErrorBody(response);
      throw new MeetingAccessError(
        details.message ?? `Request failed (${response.status})`,
        details.status,
        response.status,
      );
    }
    throw new MeetingAccessError(error.message);
  }
  if (data == null) {
    throw new MeetingAccessError("The meeting service returned no data");
  }
  return data;
}

/**
 * Requests a short-lived, room-scoped LiveKit JWT for an authenticated CRM
 * user. The server refuses invited / waiting / declined users with a
 * MeetingAccessError whose `status` names the reason.
 */
export async function fetchMeetingLiveKitToken(
  meetingId: string | number,
): Promise<LiveKitConnectionInfo> {
  assertBackend(`${MEETING_BRAND} needs the server to be set up.`);

  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();
  if (sessionError) {
    throw new LiveKitConfigError(
      `Could not verify the current session: ${sessionError.message}`,
    );
  }
  if (!sessionData.session) {
    throw new LiveKitConfigError(`Sign in before joining a ${MEETING_BRAND}.`);
  }

  const data = await invokeMeetingFunction<LiveKitConnectionInfo>(
    "meeting-token",
    { meeting_id: String(meetingId) },
  );
  if (!data.token || !data.url || !data.room) {
    throw new LiveKitConfigError(
      `${MEETING_BRAND} could not start. Please try again.`,
    );
  }
  return data;
}

/** Host / meeting-manager decision on a WAITING guest or internal attendee. */
export async function admitOrDeclineParticipant(
  meetingId: string | number,
  participantId: string,
  action: "admit" | "decline",
): Promise<{ status: MeetingInviteStatus }> {
  assertBackend("Meeting admission cannot be updated.");
  return invokeMeetingFunction("meeting-guest-admit", {
    meeting_id: String(meetingId),
    participant_id: participantId,
    action,
  });
}

export interface InviteMembersResult {
  invited: string[];
  already_invited: string[];
  not_eligible: string[];
}

/** Host / meeting-manager invites internal employees of the meeting tenant. */
export async function inviteMeetingMembers(
  meetingId: string | number,
  userIds: string[],
): Promise<InviteMembersResult> {
  assertBackend("Invitations cannot be sent.");
  return invokeMeetingFunction("meeting-invite", {
    meeting_id: String(meetingId),
    user_ids: userIds,
  });
}

/** An invited employee asks the host to admit them (invited -> waiting). */
export async function requestMeetingEntry(
  meetingId: string | number,
): Promise<{ status: MeetingInviteStatus }> {
  assertBackend("Meeting entry cannot be requested.");
  return invokeMeetingFunction("meeting-member-request", {
    meeting_id: String(meetingId),
  });
}

/**
 * Asks the server to end meetings that say "live" but whose video room is
 * empty. Returns how many were ended; never throws, because the meetings
 * list must still load if this housekeeping step fails.
 */
export async function sweepEmptyMeetings(): Promise<number> {
  if (!isSupabaseBackendAvailable()) return 0;
  try {
    const result = await invokeMeetingFunction<{ ended: number }>(
      "meeting-sweep",
      {},
    );
    return Number(result.ended ?? 0);
  } catch (error) {
    console.warn("Could not tidy up finished meetings", error);
    return 0;
  }
}

/** Host-only LiveKit moderation action, enforced by the Edge Function. */
export async function moderateMeeting(
  meetingId: string | number,
  action: "remove_participant" | "end_room",
  participantIdentity?: string,
): Promise<void> {
  assertBackend("Moderation is unavailable.");
  // Errors carry the server's reason (e.g. "The video service rejected the
  // request") instead of supabase-js's generic "non-2xx status code".
  await invokeMeetingFunction<{ ok: boolean }>("meeting-moderate", {
    meeting_id: String(meetingId),
    action,
    participant_identity: participantIdentity,
  });
}

export interface GuestRequestResponse {
  meeting_id: string;
  meeting_title?: string;
  participant_id: string;
  ticket: string;
  status: "waiting" | "admitted";
  message: string;
}

/** Calls a PUBLIC guest function with only the publishable key. */
async function postPublicGuestFunction(
  name: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: import.meta.env.VITE_SB_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(body),
  });
}

/** Public (unauthenticated) guest join request by join code. */
export async function submitGuestJoinRequest(params: {
  joinCode: string;
  guestName: string;
  guestEmail?: string;
}): Promise<GuestRequestResponse> {
  assertBackend("Meeting guests cannot be admitted.");
  const res = await postPublicGuestFunction("meeting-guest-request", {
    join_code: params.joinCode,
    guest_name: params.guestName,
    guest_email: params.guestEmail,
  });
  if (!res.ok) {
    const details = await readErrorBody(res);
    throw new MeetingAccessError(
      details.message ?? "Unable to request access to this meeting",
      details.status,
      res.status,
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
 * Polls for host admission and retrieves a restricted LiveKit JWT once
 * admitted. Throws MeetingAccessError (httpStatus 404) when the meeting is
 * no longer available; other failures are transient and may be retried.
 */
export async function pollGuestLiveKitToken(
  meetingId: string,
  participantId: string,
): Promise<GuestTokenPollResponse> {
  assertBackend("Guest access cannot be checked.");
  const res = await postPublicGuestFunction("meeting-guest-token", {
    meeting_id: meetingId,
    participant_id: participantId,
  });
  if (res.status === 202) {
    return { status: "waiting", message: "Waiting for host admission" };
  }
  if (res.status === 403) {
    return { status: "declined", message: "Host declined admission" };
  }
  if (!res.ok) {
    const details = await readErrorBody(res);
    throw new MeetingAccessError(
      details.message ?? `Guest token request failed (${res.status})`,
      details.status,
      res.status,
    );
  }
  return (await res.json()) as GuestTokenPollResponse;
}
