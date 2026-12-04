import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface SchedulerRequest {
  title: string;
  kind: "scheduled";
  project_id?: string;
  lead_id?: string;
  date: string;
  start_time: string;
  duration_minutes: number;
  timezone: string;
  internal_attendees: string[];
  guests: { name: string; email?: string }[];
  agenda: string;
  join_before_host?: boolean;
  reminders: { minutes: number; send_to: string[] }[];
}

function generateSecureCode(length = 8): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function generateSecureRoomName(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `meet-${hex}`;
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

      // Verify caller has active tenant membership
      const { data: membership, error: memError } = await supabase
        .from("tenant_memberships")
        .select("tenant_id, role_id, status, roles(key, scope)")
        .eq("user_id", caller.id)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();

      if (memError || !membership) {
        return createErrorResponse(403, "User has no active tenant membership");
      }

      const tenantId = membership.tenant_id;

      let body: SchedulerRequest;
      try {
        body = (await req.json()) as SchedulerRequest;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      if (
        !body.title ||
        !body.date ||
        !body.start_time ||
        !body.duration_minutes
      ) {
        return createErrorResponse(400, "Missing required scheduling fields");
      }

      let projectValidation: any = null;
      if (body.project_id) {
        const { data: project, error: pError } = await supabase
          .from("projects")
          .select("id, tenant_id, manager_id, title")
          .eq("id", body.project_id)
          .eq("tenant_id", tenantId)
          .single();

        if (pError || !project) {
          return createErrorResponse(404, "Project not found or access denied");
        }
        projectValidation = project;
      }

      let leadValidation: any = null;
      if (body.lead_id) {
        const { data: lead, error: lError } = await supabase
          .from("leads")
          .select("id, tenant_id, owner_id, title, status")
          .eq("id", body.lead_id)
          .eq("tenant_id", tenantId)
          .single();

        if (lError || !lead) {
          return createErrorResponse(404, "Lead not found or access denied");
        }
        leadValidation = lead;
      }

      const roleInfo = membership.roles as {
        key?: string;
        scope?: string;
      } | null;
      const isManager =
        roleInfo?.scope === "group" ||
        roleInfo?.key === "manager_full" ||
        roleInfo?.key === "full_access";

      const hasProjectAccess = body.project_id
        ? isManager || caller.id === projectValidation?.manager_id
        : true;

      const hasLeadAccess = body.lead_id
        ? isManager || caller.id === leadValidation?.owner_id
        : true;

      if (body.project_id && !hasProjectAccess) {
        return createErrorResponse(
          403,
          "Insufficient permissions for this project",
        );
      }

      if (body.lead_id && !hasLeadAccess) {
        return createErrorResponse(
          403,
          "Insufficient permissions for this lead",
        );
      }

      const [startHour, startMinute] = body.start_time.split(":").map(Number);
      const scheduledStart = new Date(body.date);
      scheduledStart.setHours(startHour || 0, startMinute || 0, 0, 0);
      const scheduledEnd = new Date(
        scheduledStart.getTime() + body.duration_minutes * 60 * 1000,
      );

      const joinCode = generateSecureCode(8);
      const roomName = generateSecureRoomName();

      const { data: meeting, error: insertError } = await supabase
        .from("meetings")
        .insert({
          tenant_id: tenantId,
          kind: "scheduled",
          title: body.title,
          host_id: caller.id,
          project_id: body.project_id,
          lead_id: body.lead_id,
          agenda: body.agenda,
          scheduled_start: scheduledStart.toISOString(),
          scheduled_end: scheduledEnd.toISOString(),
          timezone: body.timezone || "Asia/Dubai",
          status: "scheduled",
          room_name: roomName,
          join_code: joinCode,
          guest_access: "waiting_room",
          max_guests:
            body.guests?.length > 0 ? Math.max(body.guests.length, 20) : 20,
          join_before_host: body.join_before_host ?? false,
        })
        .select()
        .single();

      if (insertError) {
        return createErrorResponse(500, "Failed to create meeting");
      }

      if (body.guests?.length > 0) {
        const guestParticipants = body.guests.map((guest) => ({
          meeting_id: meeting.id,
          guest_name: guest.name,
          guest_email: guest.email,
          role: "guest",
          invite_status: "invited",
          requested_at: new Date().toISOString(),
        }));

        await supabase.from("meeting_participants").insert(guestParticipants);
      }

      return new Response(
        JSON.stringify({
          id: meeting.id,
          room: meeting.room_name,
          join_code: meeting.join_code,
          status: meeting.status,
          guest_access: meeting.guest_access,
          message: "Meeting scheduled successfully",
          share_url: `/meet/${meeting.id}`,
        }),
        {
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(req),
          },
          status: 201,
        },
      );
    });
  });
});
