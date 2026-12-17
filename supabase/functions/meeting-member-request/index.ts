// AUTHENTICATED endpoint (gateway verify_jwt = true): an invited internal
// employee asks the host to let them in. The user id is taken ONLY from the
// verified JWT; the caller can move nothing but their own invited row.
import { OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import {
  decideMemberRequest,
  isMeetingOpen,
  parseMeetingId,
} from "../_shared/meetingAccess.ts";
import {
  hasEffectiveMembership,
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
      if (meetingId === null) {
        return jsonResponse(req, 400, {
          message: "Missing or invalid meeting_id",
        });
      }

      const meeting = await loadMeeting(supabaseAdmin, "id", meetingId);
      // Same response for "no meeting" and "not a member": no enumeration.
      if (
        !meeting ||
        !(await hasEffectiveMembership(
          supabaseAdmin,
          caller.id,
          meeting.tenant_id,
        ))
      ) {
        return jsonResponse(req, 404, { message: "Meeting not found" });
      }
      if (!isMeetingOpen(meeting)) {
        return jsonResponse(req, 409, { message: "This meeting has ended" });
      }

      const { data: participant, error } = await supabaseAdmin
        .from("meeting_participants")
        .select("id, invite_status")
        .eq("meeting_id", meeting.id)
        .eq("user_id", caller.id)
        .eq("role", "attendee")
        .maybeSingle();
      if (error) {
        console.error("invitation lookup failed", { code: error.code });
        return jsonResponse(req, 500, { message: "Unable to request entry" });
      }
      if (!participant) {
        return jsonResponse(req, 403, {
          status: "not_invited",
          message: "You have not been invited to this meeting",
        });
      }

      const decision = decideMemberRequest(participant.invite_status);
      if (decision.kind === "rejected") {
        return jsonResponse(req, 403, {
          status: decision.status,
          message: "The host declined your request",
        });
      }
      if (decision.kind === "unchanged") {
        return jsonResponse(req, 200, {
          status: decision.status,
          participant_id: participant.id,
        });
      }

      const { data: updated, error: updateError } = await supabaseAdmin
        .from("meeting_participants")
        .update({
          invite_status: decision.to,
          requested_at: new Date().toISOString(),
        })
        .eq("id", participant.id)
        .eq("user_id", caller.id)
        .eq("invite_status", "invited")
        .select("invite_status");
      if (updateError) {
        console.error("request update failed", { code: updateError.code });
        return jsonResponse(req, 500, { message: "Unable to request entry" });
      }

      return jsonResponse(req, 200, {
        // A concurrent request may already have moved the row; report waiting.
        status: updated?.[0]?.invite_status ?? "waiting",
        participant_id: participant.id,
      });
    }),
  ),
);
