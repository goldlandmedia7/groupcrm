import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface GuestRequestBody {
  meeting_id?: string;
  join_code?: string;
  guest_name: string;
  guest_email?: string;
}

function generateOpaqueTicket(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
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

    let body: GuestRequestBody;
    try {
      body = (await req.json()) as GuestRequestBody;
    } catch {
      return createErrorResponse(400, "Invalid JSON payload");
    }

    if ((!body.meeting_id && !body.join_code) || !body.guest_name?.trim()) {
      return createErrorResponse(
        400,
        "Missing meeting_id/join_code or guest_name",
      );
    }

    let query = supabase
      .from("meetings")
      .select(
        "id, title, status, guest_link_expires_at, max_guests, guest_access",
      );
    query = body.meeting_id
      ? query.eq("id", body.meeting_id)
      : query.eq("join_code", body.join_code!.trim());

    const { data: meeting, error: meError } = await query.maybeSingle();

    const isExpired =
      meeting?.guest_link_expires_at &&
      new Date() > new Date(meeting.guest_link_expires_at);

    // Uniform 404 response for unknown, disabled, or expired meetings to prevent probing
    if (
      meError ||
      !meeting ||
      meeting.guest_access === "off" ||
      (meeting.status !== "live" && meeting.status !== "scheduled") ||
      isExpired
    ) {
      return createErrorResponse(404, "Meeting unavailable or expired");
    }

    // Check actual guest count
    const { count: currentGuests } = await supabase
      .from("meeting_participants")
      .select("*", { count: "exact", head: true })
      .eq("meeting_id", meeting.id)
      .eq("role", "guest");

    if ((currentGuests ?? 0) >= (meeting.max_guests ?? 20)) {
      return createErrorResponse(403, "Maximum guest limit reached");
    }

    const initialStatus =
      meeting.guest_access === "open" ? "admitted" : "waiting";

    const { data: inserted, error: insertError } = await supabase
      .from("meeting_participants")
      .insert({
        meeting_id: meeting.id,
        guest_name: body.guest_name.trim().slice(0, 100),
        guest_email: body.guest_email?.trim().slice(0, 150) || null,
        role: "guest",
        invite_status: initialStatus,
        requested_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (insertError) {
      return createErrorResponse(500, "Failed to create guest request");
    }

    return new Response(
      JSON.stringify({
        meeting_id: meeting.id,
        meeting_title: meeting.title,
        participant_id: inserted.id,
        ticket: inserted.id,
        status: initialStatus,
        message:
          initialStatus === "admitted"
            ? "Admitted to meeting"
            : "Waiting for host admission",
      }),
      {
        headers: { "Content-Type": "application/json", ...getCorsHeaders(req) },
        status: 201,
      },
    );
  });
});
