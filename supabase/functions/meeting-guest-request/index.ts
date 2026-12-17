// PUBLIC endpoint (gateway verify_jwt = false): an external guest with no CRM
// session asks to join via the meeting's join code. All validation happens
// here; the service-role client is used only after the request is validated.
import { OptionsMiddleware } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import {
  initialGuestStatus,
  isGuestLinkUsable,
  normalizeGuestRequest,
  seatHoldingStatuses,
} from "../_shared/meetingAccess.ts";
import { jsonResponse, loadMeeting, readJson } from "../_shared/meetingDb.ts";

const UNAVAILABLE = "This meeting link is unavailable or has expired";

Deno.serve((req: Request) =>
  OptionsMiddleware(req, async (req) => {
    if (req.method !== "POST") {
      return jsonResponse(req, 405, { message: "Method Not Allowed" });
    }

    const input = normalizeGuestRequest(await readJson(req));
    if (!input.ok) return jsonResponse(req, 400, { message: input.message });

    // Uniform 404 for unknown, disabled, closed or expired links (no probing).
    const meeting = await loadMeeting(
      supabaseAdmin,
      "join_code",
      input.joinCode,
    );
    if (!meeting || !isGuestLinkUsable(meeting, new Date())) {
      return jsonResponse(req, 404, { message: UNAVAILABLE });
    }

    const { count, error: countError } = await supabaseAdmin
      .from("meeting_participants")
      .select("id", { count: "exact", head: true })
      .eq("meeting_id", meeting.id)
      .eq("role", "guest")
      .in("invite_status", seatHoldingStatuses());
    if (countError) {
      console.error("guest count failed", { code: countError.code });
      return jsonResponse(req, 500, { message: "Unable to process request" });
    }
    if ((count ?? 0) >= (meeting.max_guests ?? 20)) {
      return jsonResponse(req, 409, {
        message: "This meeting has reached its guest limit",
      });
    }

    const status = initialGuestStatus(meeting.guest_access);
    const now = new Date().toISOString();
    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("meeting_participants")
      .insert({
        meeting_id: meeting.id,
        guest_name: input.guestName,
        guest_email: input.guestEmail,
        role: "guest",
        invite_status: status,
        requested_at: now,
        ...(status === "admitted" ? { admitted_at: now } : {}),
      })
      .select("id")
      .single();
    if (insertError || !inserted) {
      console.error("guest insert failed", { code: insertError?.code });
      return jsonResponse(req, 500, { message: "Unable to process request" });
    }

    return jsonResponse(req, 201, {
      meeting_id: String(meeting.id),
      meeting_title: meeting.title,
      participant_id: inserted.id,
      ticket: inserted.id,
      status,
      message:
        status === "admitted"
          ? "Admitted to meeting"
          : "Waiting for host admission",
    });
  }),
);
