import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface StartMeetingRequest {
  conversation_id: string;
  kind: "instant" | "scheduled" | "call";
  title?: string;
  scheduled_start?: string;
  scheduled_end?: string;
  max_guests?: number;
  guest_access?: "off" | "waiting_room" | "open";
  join_before_host?: boolean;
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

function generateSecureRoomName(prefix: string): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${prefix}-${hex}`;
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

      let body: StartMeetingRequest;
      try {
        body = (await req.json()) as StartMeetingRequest;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      if (!body.conversation_id) {
        return createErrorResponse(400, "Missing conversation_id");
      }

      // Verify caller has an active tenant membership
      const { data: memberships, error: memError } = await supabase
        .from("tenant_memberships")
        .select("tenant_id, role_id, status")
        .eq("user_id", caller.id)
        .eq("status", "active");

      if (memError || !memberships?.length) {
        return createErrorResponse(403, "User has no active tenant membership");
      }

      const allowedTenantIds = memberships.map((m) => m.tenant_id);

      // Validate conversation exists and belongs to one of caller's active tenants
      const { data: conversation, error: convError } = await supabase
        .from("conversations")
        .select("*")
        .eq("id", body.conversation_id)
        .in("tenant_id", allowedTenantIds)
        .maybeSingle();

      if (convError || !conversation) {
        return createErrorResponse(
          404,
          "Conversation not found or access denied",
        );
      }

      const tenantId = conversation.tenant_id;

      // Check project membership for project chats
      if (conversation.type === "project" && conversation.project_id) {
        const { data: projectMember, error: pmError } = await supabase
          .from("project_members")
          .select("user_id")
          .eq("project_id", conversation.project_id)
          .eq("user_id", caller.id)
          .maybeSingle();

        if (pmError || !projectMember) {
          return createErrorResponse(
            403,
            "You are not a member of this project",
          );
        }
      }

      if (body.kind === "instant") {
        const { data: existingMeeting } = await supabase
          .from("meetings")
          .select("id, room_name, join_code")
          .eq("conversation_id", body.conversation_id)
          .eq("kind", "instant")
          .eq("status", "live")
          .maybeSingle();

        if (existingMeeting && !req.headers.get("X-Force-New")) {
          return new Response(
            JSON.stringify({
              kind: "instant",
              id: existingMeeting.id,
              room: existingMeeting.room_name,
              join_code: existingMeeting.join_code,
              is_live: true,
            }),
            {
              headers: {
                "Content-Type": "application/json",
                ...getCorsHeaders(req),
              },
              status: 200,
            },
          );
        }

        const roomName = generateSecureRoomName("proj");
        const joinCode = generateSecureCode(8);

        const { data: newMeeting, error: insertError } = await supabase
          .from("meetings")
          .insert({
            tenant_id: tenantId,
            kind: "instant",
            title: body.title || `Call in ${conversation.name}`,
            host_id: caller.id,
            project_id: conversation.project_id,
            conversation_id: body.conversation_id,
            scheduled_start: null,
            scheduled_end: null,
            timezone: "Asia/Dubai",
            status: "live",
            room_name: roomName,
            join_code: joinCode,
            max_guests: body.max_guests ?? 20,
            guest_access: body.guest_access ?? "waiting_room",
            join_before_host: body.join_before_host ?? false,
          })
          .select()
          .single();

        if (insertError) {
          return createErrorResponse(500, "Failed to create meeting");
        }

        return new Response(
          JSON.stringify({
            kind: "instant",
            id: newMeeting.id,
            room: newMeeting.room_name,
            join_code: newMeeting.join_code,
            is_live: true,
          }),
          {
            headers: {
              "Content-Type": "application/json",
              ...getCorsHeaders(req),
            },
            status: 201,
          },
        );
      }

      if (body.kind === "scheduled") {
        const scheduledStart = body.scheduled_start
          ? new Date(body.scheduled_start).toISOString()
          : null;
        const scheduledEnd = body.scheduled_end
          ? new Date(body.scheduled_end).toISOString()
          : null;

        const { data: scheduledMeeting, error: smError } = await supabase
          .from("meetings")
          .insert({
            tenant_id: tenantId,
            kind: "scheduled",
            title: body.title || "Scheduled Meeting",
            host_id: caller.id,
            project_id: conversation.project_id,
            conversation_id: body.conversation_id,
            scheduled_start: scheduledStart,
            scheduled_end: scheduledEnd,
            timezone: "Asia/Dubai",
            status: "scheduled",
            room_name: generateSecureRoomName("meet"),
            join_code: generateSecureCode(8),
            max_guests: body.max_guests ?? 20,
            guest_access: body.guest_access ?? "waiting_room",
            join_before_host: body.join_before_host ?? false,
          })
          .select()
          .single();

        if (smError) {
          return createErrorResponse(500, "Failed to create scheduled meeting");
        }

        return new Response(
          JSON.stringify({ kind: "scheduled", id: scheduledMeeting.id }),
          {
            headers: {
              "Content-Type": "application/json",
              ...getCorsHeaders(req),
            },
            status: 201,
          },
        );
      }

      if (body.kind === "call") {
        const roomName = generateSecureRoomName("call");
        const joinCode = generateSecureCode(8);

        const { data: callMeeting, error: insertError } = await supabase
          .from("meetings")
          .insert({
            tenant_id: tenantId,
            kind: "call",
            title: body.title || "Call",
            host_id: caller.id,
            project_id: conversation.project_id,
            conversation_id: body.conversation_id,
            scheduled_start: new Date().toISOString(),
            scheduled_end: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
            timezone: "Asia/Dubai",
            status: "live",
            room_name: roomName,
            join_code: joinCode,
            max_guests: 2,
            guest_access: "open",
            join_before_host: false,
          })
          .select()
          .single();

        if (insertError) {
          return createErrorResponse(500, "Failed to create call");
        }

        return new Response(
          JSON.stringify({
            kind: "call",
            id: callMeeting.id,
            room: callMeeting.room_name,
            join_code: callMeeting.join_code,
            is_live: true,
            call_duration_minutes: 30,
          }),
          {
            headers: {
              "Content-Type": "application/json",
              ...getCorsHeaders(req),
            },
            status: 201,
          },
        );
      }

      return createErrorResponse(
        400,
        "Invalid kind. Use 'instant', 'scheduled', or 'call'",
      );
    });
  });
});
