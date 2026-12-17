// Pure authorization / state-transition rules for meeting admission.
// No I/O here: every Edge Function loads the rows, then asks these helpers
// what is allowed, so the rules can be unit-tested in isolation.

export type InviteStatus =
  | "invited"
  | "waiting"
  | "admitted"
  | "declined"
  | "joined"
  | "left"
  | "removed";

export type ParticipantRole = "host" | "attendee" | "guest";

export interface MeetingAccessRow {
  status: string;
  guest_access: string;
  guest_link_expires_at?: string | null;
}

export interface MembershipRow {
  status: string;
  effective_from?: string | null;
  effective_to?: string | null;
}

export const GUEST_NAME_MAX = 100;
export const GUEST_EMAIL_MAX = 150;
export const MAX_INVITES_PER_REQUEST = 50;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOIN_CODE_RE = /^[A-Za-z0-9-]{4,40}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;

/** Statuses that still occupy a guest seat (declined/left/removed free it). */
const SEAT_HOLDING_STATUSES: InviteStatus[] = ["waiting", "admitted", "joined"];
const TOKEN_STATUSES: InviteStatus[] = ["admitted", "joined"];
const CLOSED_MEETING_STATUSES = ["ended", "cancelled", "missed"];

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function parseMeetingId(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^[1-9][0-9]{0,17}$/.test(text)) {
    return null;
  }
  return Number(text);
}

export function seatHoldingStatuses(): InviteStatus[] {
  return [...SEAT_HOLDING_STATUSES];
}

export function isMeetingOpen(meeting: { status: string }): boolean {
  return !CLOSED_MEETING_STATUSES.includes(meeting.status);
}

export function isMembershipEffective(
  membership: MembershipRow | null | undefined,
  now: Date,
): boolean {
  if (!membership || membership.status !== "active") return false;
  if (membership.effective_from && new Date(membership.effective_from) > now) {
    return false;
  }
  if (membership.effective_to && new Date(membership.effective_to) <= now) {
    return false;
  }
  return true;
}

/** A public guest link is usable: guests allowed, meeting open, not expired. */
export function isGuestLinkUsable(
  meeting: MeetingAccessRow | null | undefined,
  now: Date,
): boolean {
  if (!meeting) return false;
  if (
    meeting.guest_access !== "waiting_room" &&
    meeting.guest_access !== "open"
  ) {
    return false;
  }
  if (meeting.status !== "live" && meeting.status !== "scheduled") return false;
  if (
    meeting.guest_link_expires_at &&
    new Date(meeting.guest_link_expires_at) <= now
  ) {
    return false;
  }
  return true;
}

export type GuestInputResult =
  | { ok: true; joinCode: string; guestName: string; guestEmail: string | null }
  | { ok: false; message: string };

/** Validates and normalizes the untrusted public guest request body. */
export function normalizeGuestRequest(body: unknown): GuestInputResult {
  if (!body || typeof body !== "object") {
    return { ok: false, message: "Invalid request body" };
  }
  const raw = body as Record<string, unknown>;
  const joinCode =
    typeof raw.join_code === "string" ? raw.join_code.trim() : "";
  if (!JOIN_CODE_RE.test(joinCode)) {
    return { ok: false, message: "A valid join code is required" };
  }
  const guestName =
    typeof raw.guest_name === "string"
      ? raw.guest_name.replace(CONTROL_CHARS_RE, "").trim()
      : "";
  if (!guestName || guestName.length > GUEST_NAME_MAX) {
    return {
      ok: false,
      message: `Name is required (max ${GUEST_NAME_MAX} characters)`,
    };
  }
  let guestEmail: string | null = null;
  if (raw.guest_email !== undefined && raw.guest_email !== null) {
    const email =
      typeof raw.guest_email === "string" ? raw.guest_email.trim() : "";
    if (email) {
      if (email.length > GUEST_EMAIL_MAX || !EMAIL_RE.test(email)) {
        return { ok: false, message: "Email address is invalid" };
      }
      guestEmail = email.toLowerCase();
    }
  }
  return { ok: true, joinCode, guestName, guestEmail };
}

/** waiting_room puts a guest in the queue; open admits immediately. */
export function initialGuestStatus(guestAccess: string): InviteStatus {
  return guestAccess === "open" ? "admitted" : "waiting";
}

export type GuestTokenDecision =
  "issue" | "waiting" | "declined" | "unavailable";

export function decideGuestToken(
  meeting: MeetingAccessRow | null | undefined,
  participant: { role: string; invite_status: string } | null | undefined,
  now: Date,
): GuestTokenDecision {
  if (!isGuestLinkUsable(meeting, now)) return "unavailable";
  if (!participant || participant.role !== "guest") return "unavailable";
  const status = participant.invite_status as InviteStatus;
  if (status === "declined") return "declined";
  if (status === "left" || status === "removed") return "unavailable";
  if (TOKEN_STATUSES.includes(status)) return "issue";
  if (status === "waiting" && meeting!.guest_access === "open") return "issue";
  return "waiting";
}

export type MemberTokenDecision =
  | "issue"
  | "not_member"
  | "meeting_closed"
  | "not_invited"
  | "invited"
  | "waiting"
  | "declined";

/**
 * Internal CRM user token rule. Hosts and meeting managers enter directly;
 * everyone else needs an invitation the host has admitted. Project
 * membership alone no longer grants entry (see docs/assumptions.md).
 */
export function decideMemberToken(input: {
  meetingStatus: string;
  isHost: boolean;
  isManager: boolean;
  hasEffectiveMembership: boolean;
  participantStatus: string | null;
}): MemberTokenDecision {
  if (!isMeetingOpen({ status: input.meetingStatus })) return "meeting_closed";
  if (input.isManager) return "issue";
  if (!input.hasEffectiveMembership) return "not_member";
  if (input.isHost) return "issue";
  const status = input.participantStatus as InviteStatus | null;
  if (!status) return "not_invited";
  if (TOKEN_STATUSES.includes(status)) return "issue";
  if (status === "invited") return "invited";
  if (status === "waiting") return "waiting";
  return "declined";
}

export type MemberRequestDecision =
  | { kind: "transition"; to: "waiting" }
  | { kind: "unchanged"; status: InviteStatus }
  | { kind: "rejected"; status: InviteStatus };

/** Internal invitee asks to be let in. Only invited -> waiting changes state. */
export function decideMemberRequest(current: string): MemberRequestDecision {
  const status = current as InviteStatus;
  if (status === "invited") return { kind: "transition", to: "waiting" };
  if (status === "waiting" || TOKEN_STATUSES.includes(status)) {
    return { kind: "unchanged", status };
  }
  return { kind: "rejected", status };
}

/** Host admit/decline is only valid for a participant currently waiting. */
export function decideAdmission(
  current: string,
  action: unknown,
): InviteStatus | null {
  if (current !== "waiting") return null;
  if (action === "admit") return "admitted";
  if (action === "decline") return "declined";
  return null;
}

export function parseInviteUserIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (value.length > MAX_INVITES_PER_REQUEST) return null;
  if (!value.every(isUuid)) return null;
  return [...new Set(value.map((id) => id.toLowerCase()))];
}
