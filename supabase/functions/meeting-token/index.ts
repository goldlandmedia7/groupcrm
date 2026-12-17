// AUTHENTICATED endpoint (gateway verify_jwt = true): mints a LiveKit room
// token for an internal CRM user. Hosts and meetings.manage holders enter
// directly; every other user needs an invitation the host has ADMITTED.
// Invited / waiting / declined users get a status answer, never a token.
import { OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { mintLiveKitJwt } from "../_shared/livekitToken.ts";
import { decideMemberToken, parseMeetingId } from "../_shared/meetingAccess.ts";
import {
  hasEffectiveMembership,
  isMeetingManager,
  jsonResponse,
  loadMeeting,
  readJson,
} from "../_shared/meetingDb.ts";

const MEMBER_TOKEN_TTL_SECONDS = 1800;

const DENIAL_MESSAGES: Record<string, { status: number; message: string }> = {
  not_member: { status: 404, message: "Meeting not found" },
  meeting_closed: { status: 409, message: "This meeting has ended" },
  not_invited: {
    status: 403,
    message: "You have not been invited to this meeting",
  },
  invited: {
    status: 403,
    message: "Ask the host to let you in before joining",
  },
  waiting: { status: 403, message: "Waiting for the host to admit you" },
  declined: { status: 403, message: "The host declined your request" },
};

Deno.serve((req: Request) =>
  OptionsMiddleware(req, (req) =>
    UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return jsonResponse(req, 405, { message: "Method Not Allowed" });
      }

      const body = (await readJson(req)) as Record<string, unknown> | null;
      const meetingId = parseMeetingId(body?.meeting_id);
      if (meetingId === null) {
        return jsonResponse(req, 400, {
          message: "Missing or invalid meeting_id",
        });
      }

      const meeting = await loadMeeting(supabaseAdmin, "id", meetingId);
      if (!meeting) {
        return jsonResponse(req, 404, { message: "Meeting not found" });
      }

      const [isManager, hasMembership, participantResult] = await Promise.all([
        isMeetingManager(supabaseAdmin, caller.id, meeting.tenant_id),
        hasEffectiveMembership(supabaseAdmin, caller.id, meeting.tenant_id),
        supabaseAdmin
          .from("meeting_participants")
          .select("invite_status")
          .eq("meeting_id", meeting.id)
          .eq("user_id", caller.id)
          .maybeSingle(),
      ]);
      if (participantResult.error) {
        console.error("participant lookup failed", {
          code: participantResult.error.code,
        });
        return jsonResponse(req, 500, { message: "Unable to check access" });
      }

      const isHost = meeting.host_id === caller.id;
      const decision = decideMemberToken({
        meetingStatus: meeting.status,
        isHost,
        isManager,
        hasEffectiveMembership: hasMembership,
        participantStatus: participantResult.data?.invite_status ?? null,
      });
      if (decision !== "issue") {
        const denial = DENIAL_MESSAGES[decision];
        return jsonResponse(req, denial.status, {
          status: decision,
          message: denial.message,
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

      const canModerate = isHost || isManager;
      const { token, expiresAt } = await mintLiveKitJwt({
        apiKey,
        apiSecret,
        room: meeting.room_name,
        identity: caller.id,
        name: caller.email || caller.id,
        metadata: JSON.stringify({ role: canModerate ? "host" : "member" }),
        isHost: canModerate,
        ttlSeconds: MEMBER_TOKEN_TTL_SECONDS,
      });

      return jsonResponse(req, 200, {
        url: livekitUrl,
        room: meeting.room_name,
        token,
        expires_at: expiresAt,
        meeting_id: String(meeting.id),
      });
    }),
  ),
);
