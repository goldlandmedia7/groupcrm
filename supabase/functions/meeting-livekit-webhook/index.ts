// PUBLIC endpoint (verify_jwt = false): LiveKit calls it, not a signed-in
// user, so every delivery is authenticated by LiveKit's own signature (see
// _shared/livekitWebhook.ts) before anything is read. When a room finishes
// (the last person left), the matching meeting is marked ended at once.
// Idempotent: a repeated or late delivery only touches meetings still live.
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { verifyLiveKitWebhook } from "../_shared/livekitWebhook.ts";

const MAX_BODY_BYTES = 64 * 1024;

const reply = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply(405, "Method Not Allowed");

  const apiKey = Deno.env.get("LIVEKIT_API_KEY");
  const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!apiKey || !apiSecret) return reply(503, "Video service not configured");

  const rawBody = await req.text();
  if (rawBody.length > MAX_BODY_BYTES) return reply(413, "Payload too large");

  const event = await verifyLiveKitWebhook({
    rawBody,
    authorization: req.headers.get("Authorization"),
    apiKey,
    apiSecret,
  });
  if (!event) return reply(401, "Invalid signature");

  const roomName = event.room?.name?.slice(0, 200);
  if (event.event !== "room_finished" || !roomName) {
    // Other events are acknowledged and ignored.
    return reply(200, "ignored");
  }

  const { data: ended, error } = await supabaseAdmin
    .from("meetings")
    .update({ status: "ended", updated_at: new Date().toISOString() })
    .eq("room_name", roomName)
    .eq("status", "live")
    .select("id, tenant_id, host_id");
  if (error) {
    console.error("webhook meeting end failed", { code: error.code });
    // A 5xx makes LiveKit retry the delivery later.
    return reply(500, "Could not update the meeting");
  }

  const withHost = (ended ?? []).filter((meeting) => meeting.host_id);
  if (withHost.length < (ended?.length ?? 0)) {
    console.warn("auto-ended meetings without a host are not audited", {
      meeting_ids: (ended ?? [])
        .filter((meeting) => !meeting.host_id)
        .map((meeting) => meeting.id),
    });
  }
  if (withHost.length) {
    const { error: auditError } = await supabaseAdmin
      .from("user_access_audit_events")
      .insert(
        // The log needs a person as actor: the meeting's host, with the
        // entry marked automatic so nobody reads it as the host's action.
        withHost.map((meeting) => ({
          actor_user_id: meeting.host_id,
          tenant_id: meeting.tenant_id,
          action: "meeting.auto_ended",
          details: {
            meeting_id: meeting.id,
            automatic: true,
            reason: "Everyone left the video room",
            livekit_event_id: event.id ?? null,
          },
        })),
      );
    if (auditError) {
      console.error("webhook audit insert failed", { code: auditError.code });
    }
  }

  return reply(200, "ok");
});
