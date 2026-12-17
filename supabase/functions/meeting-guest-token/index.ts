// PUBLIC endpoint (gateway verify_jwt = false): a guest polls with the
// unguessable participant UUID returned by meeting-guest-request. A LiveKit
// token is minted only for a guest row the host admitted (or open access).
import { OptionsMiddleware } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { mintLiveKitJwt } from "../_shared/livekitToken.ts";
import {
  decideGuestToken,
  isUuid,
  parseMeetingId,
} from "../_shared/meetingAccess.ts";
import { jsonResponse, loadMeeting, readJson } from "../_shared/meetingDb.ts";

const GUEST_TOKEN_TTL_SECONDS = 1800;

Deno.serve((req: Request) =>
  OptionsMiddleware(req, async (req) => {
    if (req.method !== "POST") {
      return jsonResponse(req, 405, { message: "Method Not Allowed" });
    }

    const body = (await readJson(req)) as Record<string, unknown> | null;
    const meetingId = parseMeetingId(body?.meeting_id);
    const participantId = body?.participant_id;
    if (meetingId === null || !isUuid(participantId)) {
      return jsonResponse(req, 400, {
        message: "Missing or invalid meeting_id / participant_id",
      });
    }

    const meeting = await loadMeeting(supabaseAdmin, "id", meetingId);
    const { data: participant, error } = await supabaseAdmin
      .from("meeting_participants")
      .select("id, guest_name, invite_status, role")
      .eq("id", participantId)
      .eq("meeting_id", meetingId)
      .maybeSingle();
    if (error) {
      console.error("guest participant lookup failed", { code: error.code });
      return jsonResponse(req, 500, { message: "Unable to check admission" });
    }

    const decision = decideGuestToken(meeting, participant, new Date());
    if (decision === "unavailable") {
      return jsonResponse(req, 404, {
        status: "unavailable",
        message: "This meeting is unavailable",
      });
    }
    if (decision === "declined") {
      return jsonResponse(req, 403, {
        status: "declined",
        message: "Host declined admission",
      });
    }
    if (decision === "waiting") {
      return jsonResponse(req, 202, {
        status: "waiting",
        message: "Waiting for host admission",
      });
    }

    const livekitUrl = Deno.env.get("LIVEKIT_URL");
    const apiKey = Deno.env.get("LIVEKIT_API_KEY");
    const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
    if (!livekitUrl || !apiKey || !apiSecret) {
      console.error("LiveKit credentials are not configured");
      return jsonResponse(req, 503, {
        message: "Video service is not configured",
      });
    }

    const { token, expiresAt } = await mintLiveKitJwt({
      apiKey,
      apiSecret,
      room: meeting!.room_name,
      identity: `guest:${participant!.id}`,
      name: `${participant!.guest_name || "Guest"} (Guest)`,
      metadata: JSON.stringify({ role: "guest" }),
      isHost: false,
      ttlSeconds: GUEST_TOKEN_TTL_SECONDS,
    });

    return jsonResponse(req, 200, {
      status: "admitted",
      url: livekitUrl,
      room: meeting!.room_name,
      token,
      expires_at: expiresAt,
      meeting_id: String(meeting!.id),
    });
  }),
);
