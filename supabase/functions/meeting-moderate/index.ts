// AUTHENTICATED endpoint (gateway verify_jwt = true): the host or a
// meetings.manage holder removes a participant or ends the room. A removed
// participant's row is marked `removed` so they cannot mint a new token and
// walk straight back in; ending the room also marks the meeting `ended`.
import { OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { isUuid, parseMeetingId } from "../_shared/meetingAccess.ts";
import { mintLiveKitAdminJwt } from "../_shared/livekitToken.ts";
import {
  canModerateMeeting,
  jsonResponse,
  loadMeeting,
  readJson,
} from "../_shared/meetingDb.ts";

type Action = "remove_participant" | "end_room";

class LiveKitRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const livekitRequest = async (
  method: string,
  body: { room: string; identity?: string },
): Promise<void> => {
  const url = Deno.env.get("LIVEKIT_URL")?.replace(/\/$/, "");
  const key = Deno.env.get("LIVEKIT_API_KEY");
  const secret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!url || !key || !secret) {
    throw new LiveKitRequestError("Video service is not configured", 503);
  }
  const response = await fetch(
    `${url.replace(/^wss?/, "https")}/twirp/livekit.RoomService/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await mintLiveKitAdminJwt({
          apiKey: key,
          apiSecret: secret,
          room: body.room,
        })}`,
      },
      body: JSON.stringify(body),
    },
  );
  // A room or participant that is already gone is not an error here.
  if (!response.ok && response.status !== 404) {
    console.error("LiveKit moderation failed", { status: response.status });
    throw new LiveKitRequestError(
      "The video service rejected the request",
      502,
    );
  }
};

/** LiveKit identities: `guest:<participant uuid>` or the CRM user's uuid. */
async function markRemoved(meetingId: number, identity: string) {
  const guestId = identity.startsWith("guest:") ? identity.slice(6) : null;
  let query = supabaseAdmin
    .from("meeting_participants")
    .update({ invite_status: "removed", left_at: new Date().toISOString() })
    .eq("meeting_id", meetingId);
  if (guestId && isUuid(guestId)) {
    query = query.eq("id", guestId).eq("role", "guest");
  } else if (isUuid(identity)) {
    query = query.eq("user_id", identity);
  } else {
    return;
  }
  const { error } = await query;
  if (error)
    console.error("participant removal update failed", { code: error.code });
}

Deno.serve((req: Request) =>
  OptionsMiddleware(req, (req) =>
    UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return jsonResponse(req, 405, { message: "Method Not Allowed" });
      }
      const body = (await readJson(req)) as Record<string, unknown> | null;
      const meetingId = parseMeetingId(body?.meeting_id);
      const action = body?.action as Action | undefined;
      const identity =
        typeof body?.participant_identity === "string"
          ? body.participant_identity.slice(0, 200)
          : undefined;
      if (
        meetingId === null ||
        (action !== "remove_participant" && action !== "end_room")
      ) {
        return jsonResponse(req, 400, {
          message: "meeting_id and a valid action are required",
        });
      }
      if (action === "remove_participant" && !identity) {
        return jsonResponse(req, 400, {
          message: "participant_identity is required",
        });
      }
      if (action === "remove_participant" && identity === caller.id) {
        return jsonResponse(req, 400, {
          message: "You cannot remove yourself",
        });
      }

      const meeting = await loadMeeting(supabaseAdmin, "id", meetingId);
      if (!meeting) {
        return jsonResponse(req, 404, { message: "Meeting not found" });
      }
      if (!(await canModerateMeeting(supabaseAdmin, caller.id, meeting))) {
        return jsonResponse(req, 403, {
          message: "Only the meeting host or a meeting manager may moderate",
        });
      }

      try {
        if (action === "end_room") {
          await livekitRequest("DeleteRoom", { room: meeting.room_name });
        } else {
          await livekitRequest("RemoveParticipant", {
            room: meeting.room_name,
            identity,
          });
        }
      } catch (err) {
        const status = err instanceof LiveKitRequestError ? err.status : 502;
        const message =
          err instanceof Error ? err.message : "Moderation action failed";
        return jsonResponse(req, status, { message });
      }

      if (action === "end_room") {
        const { error } = await supabaseAdmin
          .from("meetings")
          .update({ status: "ended", updated_at: new Date().toISOString() })
          .eq("id", meeting.id);
        if (error)
          console.error("meeting end update failed", { code: error.code });
      } else {
        await markRemoved(meeting.id, identity!);
      }

      const { error: auditError } = await supabaseAdmin
        .from("user_access_audit_events")
        .insert({
          actor_user_id: caller.id,
          tenant_id: meeting.tenant_id,
          action: `meeting.${action}`,
          details: {
            meeting_id: meeting.id,
            room_name: meeting.room_name,
            participant_identity: identity ?? null,
          },
        });
      if (auditError) {
        console.error("moderation audit insert failed", {
          code: auditError.code,
        });
      }

      return jsonResponse(req, 200, { ok: true });
    }),
  ),
);
