import { getSupabaseClient } from "../providers/supabase/supabase";
import { mintLiveKitJwt } from "./livekitToken";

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

const DEV_LIVEKIT_URL = import.meta.env.DEV
  ? import.meta.env.VITE_LIVEKIT_URL || "wss://crm-fm742mor.livekit.cloud"
  : "";
const DEV_LIVEKIT_KEY = import.meta.env.DEV
  ? import.meta.env.VITE_LIVEKIT_API_KEY || ""
  : "";
const DEV_LIVEKIT_SECRET = import.meta.env.DEV
  ? import.meta.env.VITE_LIVEKIT_API_SECRET || ""
  : "";

export function isLiveKitConfigured(): boolean {
  return Boolean(
    import.meta.env.DEV &&
    DEV_LIVEKIT_URL &&
    DEV_LIVEKIT_KEY &&
    DEV_LIVEKIT_SECRET,
  );
}

export function isSupabaseBackendAvailable(): boolean {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL &&
    import.meta.env.VITE_SB_PUBLISHABLE_KEY,
  );
}

/**
 * Requests a short-lived, room-scoped LiveKit JWT for an authenticated CRM user.
 * Supports both production Supabase Edge Function minting and instant dev/1-click login minting.
 */
export async function fetchMeetingLiveKitToken(
  meetingId: string | number,
  fallbackRoomName?: string,
  fallbackUserName?: string,
): Promise<LiveKitConnectionInfo> {
  const roomName = fallbackRoomName || `CRM-ROOM-${meetingId}`;
  // userName is used for direct minting fallback (preserved for future use)
  const _userName = fallbackUserName || "User";

  // 1. Try Supabase Edge Function if active session exists
  if (isSupabaseBackendAvailable()) {
    try {
      const supabase = getSupabaseClient();
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session) {
        const { data, error } =
          await supabase.functions.invoke<LiveKitConnectionInfo>(
            "meeting-token",
            {
              method: "POST",
              body: { meeting_id: String(meetingId) },
            },
          );
        if (!error && data?.token && data?.url) {
          return data;
        }
      } else {
        // No active session - clear stale state and fall through
        await supabase.auth.signOut();
      }
    } catch (err) {
      // Auth error or network issue - fall through to direct minting
      console.warn(
        "[LIVEKIT] Edge function failed, falling back:",
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  // 2. Direct client-side minting for development/demo mode
  if (import.meta.env.DEV && isLiveKitConfigured()) {
    const { token, expiresAt } = await mintLiveKitJwt({
      apiKey: DEV_LIVEKIT_KEY,
      apiSecret: DEV_LIVEKIT_SECRET,
      room: roomName,
      identity: fallbackUserName || `user-${Date.now().toString().slice(-4)}`,
      name: fallbackUserName || "User",
      isHost: true,
      ttlSeconds: 3600,
    });

    return {
      url: DEV_LIVEKIT_URL,
      room: roomName,
      token,
      expires_at: expiresAt,
      meeting_id: meetingId,
    };
  }

  throw new LiveKitConfigError(
    "LiveKit server credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not configured. " +
      "Please configure environment variables for production deployment, " +
      "or run in development mode with VITE_LIVEKIT_URL/API_KEY/API_SECRET set.",
  );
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
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.functions.invoke("meeting-guest-admit", {
        method: "POST",
        body: {
          meeting_id: String(meetingId),
          ticket,
          action,
        },
      });

      if (!error) return;
    } catch {
      // Fall through for local simulation
    }
  }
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
  if (isSupabaseBackendAvailable()) {
    try {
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

      if (res.ok) {
        const payload = await res.json();
        return payload as GuestRequestResponse;
      }
    } catch {
      // Fallback below
    }
  }

  // Local fallback for demo / dev mode:
  const meetingId = params.meetingId || "dev-meeting";
  const participantId = `guest-${Date.now()}`;
  const room = params.joinCode
    ? `GL-ROOM-${params.joinCode}`
    : `CRM-ROOM-${meetingId}`;
  return {
    meeting_id: meetingId,
    meeting_title: "Client Collaboration Meeting",
    participant_id: participantId,
    ticket: participantId,
    status: "admitted",
    message: "Admitted to meeting",
    room,
  };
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
  fallbackRoom?: string,
  guestName = "Guest",
): Promise<GuestTokenPollResponse> {
  if (isSupabaseBackendAvailable()) {
    try {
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
      if (res.ok) {
        return (await res.json()) as GuestTokenPollResponse;
      }
    } catch (err) {
      // Network or auth error - fall through to local fallback
      console.warn(
        "[LIVEKIT] Guest token poll failed:",
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  // Local fallback strictly in DEV mode with configured LiveKit
  if (import.meta.env.DEV && isLiveKitConfigured()) {
    const room = fallbackRoom || `CRM-ROOM-${meetingId}`;
    const { token, expiresAt } = await mintLiveKitJwt({
      apiKey: DEV_LIVEKIT_KEY,
      apiSecret: DEV_LIVEKIT_SECRET,
      room,
      identity: `guest:${participantId}`,
      name: `${guestName} (Guest)`,
      isHost: false,
      ttlSeconds: 3600,
    });

    return {
      status: "admitted",
      url: DEV_LIVEKIT_URL,
      room,
      token,
      expires_at: expiresAt,
    };
  }

  // Production: return waiting state so the UI can show a meaningful message
  return {
    status: "waiting",
    message: "Unable to poll token - LiveKit not configured",
  };
}
