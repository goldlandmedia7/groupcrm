import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface DetailRequest {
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

      let body: DetailRequest;
      try {
        body = (await req.json()) as DetailRequest;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      if (!body.meeting_id) {
        return createErrorResponse(400, "Missing meeting_id");
      }

      const { data: meeting, error: meError } = await supabase
        .from("meetings")
        .select(
          `
          *,
          project:projects!left(title, name, status),
          lead:leads!left(title, status)
        `,
        )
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

      // Derive identity strictly from verified caller JWT
      const isHost = meeting.host_id === caller.id;
      let hasProjectAccess = false;
      let isParticipant = false;

      if (meeting.project_id) {
        const { data: member } = await supabase
          .from("project_members")
          .select("id")
          .eq("project_id", meeting.project_id)
          .eq("user_id", caller.id)
          .maybeSingle();
        hasProjectAccess = !!member;
      }

      const { data: partMember } = await supabase
        .from("meeting_participants")
        .select("id")
        .eq("meeting_id", meeting.id)
        .eq("user_id", caller.id)
        .maybeSingle();
      isParticipant = !!partMember;

      if (!isHost && !hasProjectAccess && !isParticipant) {
        return createErrorResponse(
          403,
          "Insufficient permissions to view this meeting",
        );
      }

      const { data: participants } = await supabase
        .from("meeting_participants")
        .select(
          "id, user_id, guest_name, role, invite_status, joined_at, left_at, rsvp",
        )
        .eq("meeting_id", body.meeting_id);

      const { data: outcomes } = await supabase
        .from("meeting_outcomes")
        .select("*")
        .eq("meeting_id", body.meeting_id);

      return new Response(
        JSON.stringify({
          meeting: {
            id: meeting.id,
            title: meeting.title,
            kind: meeting.kind,
            status: meeting.status,
            host_id: meeting.host_id,
            project: meeting.project,
            lead: meeting.lead,
            agenda: meeting.agenda,
            scheduled_start: meeting.scheduled_start,
            scheduled_end: meeting.scheduled_end,
            timezone: meeting.timezone,
            guest_access: meeting.guest_access,
            max_guests: meeting.max_guests,
            created_by: meeting.created_by,
          },
          participants: participants || [],
          outcomes: outcomes || [],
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
