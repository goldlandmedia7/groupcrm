import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { createErrorResponse } from "../_shared/utils.ts";
import { mintLiveKitJwt } from "../_shared/livekitToken.ts";

interface GuestTokenRequest {
  meeting_id: string;
  participant_id: string;
}

serve(async (req: Request) => {
  return OptionsMiddleware(req, async (req) => {
    if (req.method !== "POST") {
      return createErrorResponse(405, "Method Not Allowed");
    }

    const supabaseUrl =
      Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, serviceKey);

    let body: GuestTokenRequest;
    try {
      body = (await req.json()) as GuestTokenRequest;
    } catch {
      return createErrorResponse(400, "Invalid JSON payload");
    }

    if (!body.meeting_id || !body.participant_id) {
      return createErrorResponse(400, "Missing meeting_id or participant_id");
    }

    const { data: meeting, error: meError } = await supabase
      .from("meetings")
      .select("id, room_name, status, guest_access")
      .eq("id", body.meeting_id)
      .maybeSingle();

    if (
      meError ||
      !meeting ||
      meeting.guest_access === "off" ||
      (meeting.status !== "live" && meeting.status !== "scheduled")
    ) {
      return createErrorResponse(404, "Meeting unavailable");
    }

    const { data: participant, error: peError } = await supabase
      .from("meeting_participants")
      .select("id, guest_name, invite_status, role")
      .eq("id", body.participant_id)
      .eq("meeting_id", body.meeting_id)
      .eq("role", "guest")
      .maybeSingle();

    if (peError || !participant) {
      return createErrorResponse(404, "Guest participant not found");
    }

    if (participant.invite_status === "declined") {
      return new Response(
        JSON.stringify({
          status: "declined",
          message: "Host declined admission",
        }),
        {
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(req),
          },
          status: 403,
        },
      );
    }

    if (
      participant.invite_status !== "admitted" &&
      meeting.guest_access !== "open"
    ) {
      return new Response(
        JSON.stringify({
          status: "waiting",
          message: "Waiting for host admission",
        }),
        {
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(req),
          },
          status: 202,
        },
      );
    }

    const livekitUrl = Deno.env.get("LIVEKIT_URL");
    const apiKey = Deno.env.get("LIVEKIT_API_KEY");
    const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
    if (!livekitUrl || !apiKey || !apiSecret) {
      return createErrorResponse(
        503,
        "LiveKit server credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not configured",
      );
    }

    const { token, expiresAt } = await mintLiveKitJwt({
      apiKey,
      apiSecret,
      room: meeting.room_name,
      identity: `guest:${participant.id}`,
      name: `${participant.guest_name || "Guest"} (Guest)`,
      metadata: JSON.stringify({ role: "guest" }),
      isHost: false,
      ttlSeconds: 1800,
    });

    return new Response(
      JSON.stringify({
        status: "admitted",
        url: livekitUrl,
        room: meeting.room_name,
        token,
        expires_at: expiresAt,
        meeting_id: meeting.id,
      }),
      {
        headers: { "Content-Type": "application/json", ...getCorsHeaders(req) },
        status: 200,
      },
    );
  });
});
