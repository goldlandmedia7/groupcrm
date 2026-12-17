// Service-role lookups shared by the meeting Edge Functions. Every caller
// MUST authenticate / validate the request before using these helpers.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { getCorsHeaders } from "./cors.ts";
import { isMembershipEffective } from "./meetingAccess.ts";

export function jsonResponse(
  req: Request,
  status: number,
  body: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...getCorsHeaders(req) },
  });
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export interface MeetingRow {
  id: number;
  tenant_id: number;
  host_id: string | null;
  room_name: string;
  status: string;
  guest_access: string;
  guest_link_expires_at: string | null;
  max_guests: number | null;
  title: string;
}

const MEETING_COLUMNS =
  "id, tenant_id, host_id, room_name, status, guest_access, guest_link_expires_at, max_guests, title";

export async function loadMeeting(
  db: SupabaseClient,
  column: "id" | "join_code",
  value: number | string,
): Promise<MeetingRow | null> {
  const { data, error } = await db
    .from("meetings")
    .select(MEETING_COLUMNS)
    .eq(column, value)
    .maybeSingle();
  if (error) {
    console.error("meeting lookup failed", { code: error.code });
    return null;
  }
  return (data as MeetingRow | null) ?? null;
}

export async function hasEffectiveMembership(
  db: SupabaseClient,
  userId: string,
  tenantId: number,
): Promise<boolean> {
  const { data, error } = await db
    .from("tenant_memberships")
    .select("status, effective_from, effective_to")
    .eq("tenant_id", tenantId)
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) {
    console.error("membership lookup failed", { code: error.code });
    return false;
  }
  const now = new Date();
  return (data ?? []).some((row) => isMembershipEffective(row, now));
}

/**
 * meetings.manage in the meeting's tenant (administrators included, via
 * crm_has_permission). Called with the service-role client, for which the
 * function evaluates the given user id rather than auth.uid().
 */
export async function isMeetingManager(
  db: SupabaseClient,
  userId: string,
  tenantId: number,
): Promise<boolean> {
  const { data, error } = await db.rpc("crm_has_permission", {
    _user_id: userId,
    _permission_key: "meetings.manage",
    _tenant_id: tenantId,
  });
  if (error) {
    console.error("permission check failed", { code: error.code });
    return false;
  }
  return data === true;
}

/** Host (with an effective membership) or a meetings.manage holder. */
export async function canModerateMeeting(
  db: SupabaseClient,
  userId: string,
  meeting: MeetingRow,
): Promise<boolean> {
  if (await isMeetingManager(db, userId, meeting.tenant_id)) return true;
  return (
    meeting.host_id === userId &&
    (await hasEffectiveMembership(db, userId, meeting.tenant_id))
  );
}
