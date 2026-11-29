import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface AdmitRequestBody {
  meeting_id: string;
  ticket: string;
  action: "admit" | "decline";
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

      let body: AdmitRequestBody;
      try {
        body = (await req.json()) as AdmitRequestBody;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      if (
        !body.meeting_id ||
        !body.ticket ||
        !["admit", "decline"].includes(body.action)
      ) {
        return createErrorResponse(
          400,
          "Missing or invalid meeting_id, ticket, or action",
        );
      }

      // Validate meeting exists
      const { data: meeting, error: meError } = await supabase
        .from("meetings")
        .select("id, tenant_id, host_id, status, guest_access, max_guests")
        .eq("id", body.meeting_id)
        .single();

      if (meError || !meeting) {
        return createErrorResponse(404, "Meeting not found");
      }

      // Authorize caller: must be meeting host OR an active administrator
      const isHost = meeting.host_id === caller.id;
      let isAdmin = false;
      if (!isHost) {
        const { data: sale } = await supabase
          .from("sales")
          .select("administrator")
          .eq("user_id", caller.id)
          .maybeSingle();
        isAdmin = !!sale?.administrator;
      }

      if (!isHost && !isAdmin) {
        return createErrorResponse(
          403,
          "Forbidden: Only the meeting host or an administrator may admit guests",
        );
      }

      if (meeting.guest_access === "off") {
        return createErrorResponse(403, "Guest access is disabled");
      }

      // Find waiting guest participant
      const { data: participant, error: peError } = await supabase
        .from("meeting_participants")
        .select("id, invite_status")
        .eq("meeting_id", body.meeting_id)
        .eq("id", body.ticket)
        .eq("role", "guest")
        .maybeSingle();

      if (peError || !participant) {
        return createErrorResponse(
          404,
          "Invalid ticket or guest participant not found",
        );
      }

      const newStatus = body.action === "admit" ? "admitted" : "declined";

      const { error: updateError } = await supabase
        .from("meeting_participants")
        .update({
          invite_status: newStatus,
          admitted_by: caller.id,
          admitted_at: new Date().toISOString(),
        })
        .eq("id", participant.id);

      if (updateError) {
        return createErrorResponse(500, "Failed to update participant status");
      }

      return new Response(
        JSON.stringify({
          status: newStatus,
          meeting_id: body.meeting_id,
          message:
            body.action === "admit" ? "Guest admitted" : "Guest declined",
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
