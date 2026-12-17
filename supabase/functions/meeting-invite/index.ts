// AUTHENTICATED endpoint (gateway verify_jwt = true): the meeting host or a
// meetings.manage holder invites internal employees. Each invitee must hold
// an active, in-date membership of the MEETING's tenant. Idempotent: the
// unique (meeting_id, user_id) constraint makes repeats and races no-ops.
import { OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import {
  isMeetingOpen,
  isMembershipEffective,
  MAX_INVITES_PER_REQUEST,
  parseInviteUserIds,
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
      const userIds = parseInviteUserIds(body?.user_ids);
      if (meetingId === null || !userIds) {
        return jsonResponse(req, 400, {
          message: `meeting_id and 1-${MAX_INVITES_PER_REQUEST} user UUIDs in user_ids are required`,
        });
      }

      const meeting = await loadMeeting(supabaseAdmin, "id", meetingId);
      if (!meeting) {
        return jsonResponse(req, 404, { message: "Meeting not found" });
      }
      if (!(await canModerateMeeting(supabaseAdmin, caller.id, meeting))) {
        return jsonResponse(req, 403, {
          message: "Only the meeting host or a meeting manager may invite",
        });
      }
      if (!isMeetingOpen(meeting)) {
        return jsonResponse(req, 409, { message: "This meeting has ended" });
      }

      const { data: memberships, error: membershipError } = await supabaseAdmin
        .from("tenant_memberships")
        .select("user_id, status, effective_from, effective_to")
        .eq("tenant_id", meeting.tenant_id)
        .in("user_id", userIds);
      if (membershipError) {
        console.error("membership lookup failed", {
          code: membershipError.code,
        });
        return jsonResponse(req, 500, {
          message: "Unable to send invitations",
        });
      }

      const now = new Date();
      const eligible = new Set(
        (memberships ?? [])
          .filter((m) => isMembershipEffective(m, now))
          .map((m) => String(m.user_id).toLowerCase()),
      );
      const toInvite = userIds.filter(
        (id) => eligible.has(id) && id !== meeting.host_id,
      );
      const notEligible = userIds.filter((id) => !eligible.has(id));

      let invited: string[] = [];
      if (toInvite.length > 0) {
        const { data, error } = await supabaseAdmin
          .from("meeting_participants")
          .upsert(
            toInvite.map((userId) => ({
              meeting_id: meeting.id,
              user_id: userId,
              role: "attendee",
              invite_status: "invited",
            })),
            { onConflict: "meeting_id,user_id", ignoreDuplicates: true },
          )
          .select("user_id");
        if (error) {
          console.error("invitation insert failed", { code: error.code });
          return jsonResponse(req, 500, {
            message: "Unable to send invitations",
          });
        }
        invited = (data ?? []).map((row) => String(row.user_id));
      }

      return jsonResponse(req, 200, {
        meeting_id: String(meeting.id),
        invited,
        already_invited: toInvite.filter((id) => !invited.includes(id)),
        not_eligible: notEligible,
      });
    }),
  ),
);
