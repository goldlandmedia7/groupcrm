// AUTHENTICATED endpoint (gateway verify_jwt = true). Marks meetings that
// say "live" but whose video room has nobody in it as ended, so the Meetings
// page only shows calls people can actually join. LiveKit is the source of
// truth; only meetings in the caller's own companies are touched. Safe to
// call repeatedly: a meeting people are in is never ended.
import { OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { jsonResponse } from "../_shared/meetingDb.ts";
import { isMembershipEffective } from "../_shared/meetingAccess.ts";
import { mintLiveKitRoomListJwt } from "../_shared/livekitToken.ts";
import {
  findEmptyLiveMeetings,
  occupiedRooms,
  type LiveKitRoom,
  type LiveMeeting,
} from "../_shared/meetingSweep.ts";

/** Rooms that exist on LiveKit right now, or null if it cannot be asked. */
async function listLiveKitRooms(): Promise<LiveKitRoom[] | null> {
  const url = Deno.env.get("LIVEKIT_URL")?.replace(/\/$/, "");
  const key = Deno.env.get("LIVEKIT_API_KEY");
  const secret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!url || !key || !secret) return null;
  const response = await fetch(
    `${url.replace(/^wss?/, "https")}/twirp/livekit.RoomService/ListRooms`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await mintLiveKitRoomListJwt({
          apiKey: key,
          apiSecret: secret,
        })}`,
      },
      body: "{}",
    },
  );
  if (!response.ok) {
    console.error("LiveKit ListRooms failed", { status: response.status });
    return null;
  }
  const body = (await response.json()) as { rooms?: LiveKitRoom[] };
  return body.rooms ?? [];
}

Deno.serve((req: Request) =>
  OptionsMiddleware(req, (req) =>
    UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return jsonResponse(req, 405, { message: "Method Not Allowed" });
      }

      const { data: memberships, error: membershipError } = await supabaseAdmin
        .from("tenant_memberships")
        .select("tenant_id, status, effective_from, effective_to")
        .eq("user_id", caller.id)
        .eq("status", "active");
      if (membershipError) {
        console.error("sweep membership lookup failed", {
          code: membershipError.code,
        });
        return jsonResponse(req, 500, { message: "Could not check meetings" });
      }
      const now = new Date();
      const tenantIds = [
        ...new Set(
          (memberships ?? [])
            .filter((row) => isMembershipEffective(row, now))
            .map((row) => Number(row.tenant_id)),
        ),
      ];
      if (tenantIds.length === 0) return jsonResponse(req, 200, { ended: 0 });

      const { data: live, error: liveError } = await supabaseAdmin
        .from("meetings")
        .select("id, tenant_id, room_name, updated_at")
        .eq("status", "live")
        .in("tenant_id", tenantIds)
        .limit(200);
      if (liveError) {
        console.error("sweep meeting lookup failed", { code: liveError.code });
        return jsonResponse(req, 500, { message: "Could not check meetings" });
      }
      if (!live?.length) return jsonResponse(req, 200, { ended: 0 });

      const rooms = await listLiveKitRooms();
      // Without an answer from LiveKit nothing is ended: never guess.
      if (rooms === null) return jsonResponse(req, 200, { ended: 0 });

      const endIds = findEmptyLiveMeetings(
        live as LiveMeeting[],
        occupiedRooms(rooms),
        now,
      );
      if (endIds.length === 0) return jsonResponse(req, 200, { ended: 0 });

      const { error: endError } = await supabaseAdmin
        .from("meetings")
        .update({ status: "ended", updated_at: now.toISOString() })
        .in("id", endIds)
        .eq("status", "live");
      if (endError) {
        console.error("sweep end update failed", { code: endError.code });
        return jsonResponse(req, 500, { message: "Could not update meetings" });
      }

      const byId = new Map(live.map((m) => [m.id, m]));
      const { error: auditError } = await supabaseAdmin
        .from("user_access_audit_events")
        .insert(
          endIds.map((id) => ({
            actor_user_id: caller.id,
            tenant_id: byId.get(id)?.tenant_id,
            action: "meeting.auto_ended",
            details: {
              meeting_id: id,
              reason: "The video room had nobody in it",
            },
          })),
        );
      if (auditError) {
        console.error("sweep audit insert failed", { code: auditError.code });
      }

      return jsonResponse(req, 200, { ended: endIds.length });
    }),
  ),
);
