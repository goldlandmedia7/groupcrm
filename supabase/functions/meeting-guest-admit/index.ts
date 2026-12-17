// AUTHENTICATED endpoint (gateway verify_jwt = true): the meeting host or a
// meetings.manage holder admits / declines a WAITING participant, guest or
// internal attendee. The caller identity comes from the verified JWT.
import { OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import {
  decideAdmission,
  isUuid,
  parseMeetingId,
} from "../_shared/meetingAccess.ts";
import {
  canModerateMeeting,
  jsonResponse,
  loadMeeting,
  readJson,
} from "../_shared/meetingDb.ts";

Deno.serve((req: Request) =>
  OptionsMiddleware(req, (req) =>
    UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return jsonResponse(req, 405, { message: "Method Not Allowed" });
      }

      const body = (await readJson(req)) as Record<string, unknown> | null;
      const meetingId = parseMeetingId(body?.meeting_id);
      // `ticket` is the legacy name of participant_id; both are accepted.
      const participantId = body?.participant_id ?? body?.ticket;
      const action = body?.action;
      if (
        meetingId === null ||
        !isUuid(participantId) ||
        (action !== "admit" && action !== "decline")
      ) {
        return jsonResponse(req, 400, {
          message: "Missing or invalid meeting_id, participant_id or action",
        });
      }

      const meeting = await loadMeeting(supabaseAdmin, "id", meetingId);
      if (!meeting) {
        return jsonResponse(req, 404, { message: "Meeting not found" });
      }
      if (!(await canModerateMeeting(supabaseAdmin, caller.id, meeting))) {
        return jsonResponse(req, 403, {
          message: "Only the meeting host or a meeting manager may do this",
        });
      }

      const { data: participant, error } = await supabaseAdmin
        .from("meeting_participants")
        .select("id, role, invite_status")
        .eq("id", participantId)
        .eq("meeting_id", meeting.id)
        .in("role", ["guest", "attendee"])
        .maybeSingle();
      if (error) {
        console.error("participant lookup failed", { code: error.code });
        return jsonResponse(req, 500, {
          message: "Unable to update participant",
        });
      }
      if (!participant) {
        return jsonResponse(req, 404, { message: "Participant not found" });
      }
      if (
        participant.role === "guest" &&
        action === "admit" &&
        meeting.guest_access === "off"
      ) {
        return jsonResponse(req, 403, { message: "Guest access is disabled" });
      }

      const nextStatus = decideAdmission(participant.invite_status, action);
      if (!nextStatus) {
        return jsonResponse(req, 409, {
          status: participant.invite_status,
          message: `Participant is ${participant.invite_status}, not waiting`,
        });
      }

      // Conditional on still-waiting so concurrent decisions cannot both win.
      const { data: updated, error: updateError } = await supabaseAdmin
        .from("meeting_participants")
        .update({
          invite_status: nextStatus,
          admitted_by: caller.id,
          admitted_at: new Date().toISOString(),
        })
        .eq("id", participant.id)
        .eq("invite_status", "waiting")
        .select("id");
      if (updateError) {
        console.error("participant update failed", { code: updateError.code });
        return jsonResponse(req, 500, {
          message: "Unable to update participant",
        });
      }
      if (!updated?.length) {
        return jsonResponse(req, 409, {
          message: "Participant was already handled",
        });
      }

      return jsonResponse(req, 200, {
        status: nextStatus,
        participant_id: participant.id,
        meeting_id: String(meeting.id),
        message: nextStatus === "admitted" ? "Admitted" : "Declined",
      });
    }),
  ),
);
