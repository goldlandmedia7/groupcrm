import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";
import { mintLiveKitJwt } from "../_shared/livekitToken.ts";

interface TokenRequest {
  meeting_id: string;
}

serve(async (req: Request) => {
  return OptionsMiddleware(req, async (req) => {
    return UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return createErrorResponse(405, "Method Not Allowed");
      }

      const supabaseUrl =
        Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabase = createClient(supabaseUrl, serviceKey);

      let body: TokenRequest;
      try {
        body = (await req.json()) as TokenRequest;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      if (!body.meeting_id) {
        return createErrorResponse(400, "Missing meeting_id");
      }

      // Fetch meeting
      const { data: meeting, error: meError } = await supabase
        .from("meetings")
        .select("id, tenant_id, host_id, project_id, room_name, status")
        .eq("id", body.meeting_id)
        .single();

      if (meError || !meeting) {
        return createErrorResponse(404, "Meeting not found");
      }

      // Verify caller has active membership in the meeting's tenant
      const { data: membership } = await supabase
        .from("tenant_memberships")
        .select("id, status")
        .eq("tenant_id", meeting.tenant_id)
        .eq("user_id", caller.id)
        .eq("status", "active")
        .maybeSingle();

      if (!membership) {
        return createErrorResponse(
          403,
          "Forbidden: Caller is not an active member of this tenant",
        );
      }

      const isHost = meeting.host_id === caller.id;

      let isProjectMember = false;
      if (meeting.project_id) {
        const { data: memberCheck } = await supabase
          .from("project_members")
          .select("id")
          .eq("project_id", meeting.project_id)
          .eq("user_id", caller.id)
          .maybeSingle();
        isProjectMember = !!memberCheck;
      }

      const { data: participantCheck } = await supabase
        .from("meeting_participants")
        .select("id")
        .eq("meeting_id", meeting.id)
        .eq("user_id", caller.id)
        .maybeSingle();

      const hasPermission = isHost || isProjectMember || !!participantCheck;
      if (!hasPermission) {
        return createErrorResponse(
          403,
          "Insufficient permissions to access this meeting",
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
        identity: caller.id,
        name: caller.email || caller.id,
        metadata: JSON.stringify({ role: isHost ? "host" : "member" }),
        isHost,
        ttlSeconds: 1800,
      });

      return new Response(
        JSON.stringify({
          url: livekitUrl,
          room: meeting.room_name,
          token,
          expires_at: expiresAt,
          meeting_id: meeting.id,
        }),
        {
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(req),
          },
          status: 200,
        },
      );
    });
  });
});
