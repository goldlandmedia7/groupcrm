import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

type Action = "remove_participant" | "end_room";

const livekitRequest = async (
  method: string,
  body: Record<string, unknown>,
) => {
  const url = Deno.env.get("LIVEKIT_URL")?.replace(/\/$/, "");
  const key = Deno.env.get("LIVEKIT_API_KEY");
  const secret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!url || !key || !secret)
    throw Object.assign(new Error("LiveKit credentials are not configured"), {
      status: 503,
    });
  const response = await fetch(
    `${url.replace(/^wss?/, "https")}/twirp/livekit.RoomService/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${btoa(`${key}:${secret}`)}`,
      },
      body: JSON.stringify(body),
    },
  );
  if (!response.ok)
    throw Object.assign(new Error(await response.text()), {
      status: response.status,
    });
};

Deno.serve((req) =>
  OptionsMiddleware(req, async (request) =>
    UserMiddleware(request, async (authenticatedRequest, caller) => {
      if (authenticatedRequest.method !== "POST")
        return createErrorResponse(405, "Method Not Allowed");
      const body = (await authenticatedRequest.json().catch(() => null)) as {
        meeting_id?: string;
        action?: Action;
        participant_identity?: string;
      } | null;
      if (!body?.meeting_id || !body.action)
        return createErrorResponse(400, "meeting_id and action are required");
      const supabase = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      );
      const { data: meeting } = await supabase
        .from("meetings")
        .select("room_name,host_id,tenant_id")
        .eq("id", body.meeting_id)
        .maybeSingle();
      if (!meeting) return createErrorResponse(404, "Meeting not found");
      if (meeting.host_id !== caller.id)
        return createErrorResponse(
          403,
          "Only the meeting host can moderate participants",
        );
      if (body.action !== "end_room" && !body.participant_identity)
        return createErrorResponse(400, "participant_identity is required");
      const method =
        body.action === "remove_participant"
          ? "RemoveParticipant"
          : "DeleteRoom";
      await livekitRequest(
        method,
        body.action === "end_room"
          ? { room: meeting.room_name }
          : { room: meeting.room_name, identity: body.participant_identity },
      );
      await supabase.from("user_access_audit_events").insert({
        actor_user_id: caller.id,
        tenant_id: meeting.tenant_id,
        action: `meeting.${body.action}`,
        details: {
          meeting_id: body.meeting_id,
          room_name: meeting.room_name,
          participant_identity: body.participant_identity ?? null,
        },
      });
      return new Response(JSON.stringify({ ok: true }), {
        headers: {
          "Content-Type": "application/json",
          ...getCorsHeaders(request),
        },
      });
    }),
  ),
);
