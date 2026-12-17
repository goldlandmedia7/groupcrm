// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  decideAdmission,
  decideGuestToken,
  decideMemberRequest,
  decideMemberToken,
  initialGuestStatus,
  isGuestLinkUsable,
  isMembershipEffective,
  normalizeGuestRequest,
  parseInviteUserIds,
  parseMeetingId,
} from "./meetingAccess.ts";

const NOW = new Date("2026-12-17T10:00:00Z");
const liveWaitingRoom = {
  status: "live",
  guest_access: "waiting_room",
  guest_link_expires_at: null,
};
const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

describe("isGuestLinkUsable", () => {
  it("accepts a live or scheduled meeting with waiting_room or open access", () => {
    expect(isGuestLinkUsable(liveWaitingRoom, NOW)).toBe(true);
    expect(
      isGuestLinkUsable(
        { ...liveWaitingRoom, status: "scheduled", guest_access: "open" },
        NOW,
      ),
    ).toBe(true);
  });

  it.each([
    ["guest access off", { ...liveWaitingRoom, guest_access: "off" }],
    ["unknown guest access value", { ...liveWaitingRoom, guest_access: "x" }],
    ["ended meeting", { ...liveWaitingRoom, status: "ended" }],
    ["cancelled meeting", { ...liveWaitingRoom, status: "cancelled" }],
    [
      "expired link",
      { ...liveWaitingRoom, guest_link_expires_at: "2026-12-17T09:59:59Z" },
    ],
  ])("rejects a %s", (_label, meeting) => {
    expect(isGuestLinkUsable(meeting, NOW)).toBe(false);
  });

  it("rejects a missing meeting (invalid join code)", () => {
    expect(isGuestLinkUsable(null, NOW)).toBe(false);
  });
});

describe("normalizeGuestRequest", () => {
  it("trims, strips control characters and lower-cases the email", () => {
    expect(
      normalizeGuestRequest({
        join_code: " GL-ABCD-2345 ",
        guest_name: "  Jane\u0000 Doe ",
        guest_email: " Jane@Example.COM ",
      }),
    ).toEqual({
      ok: true,
      joinCode: "GL-ABCD-2345",
      guestName: "Jane Doe",
      guestEmail: "jane@example.com",
    });
  });

  it("treats a blank email as absent", () => {
    const result = normalizeGuestRequest({
      join_code: "GL-12345",
      guest_name: "Jane",
      guest_email: "  ",
    });
    expect(result).toMatchObject({ ok: true, guestEmail: null });
  });

  it.each([
    ["no body", null],
    ["missing join code", { guest_name: "Jane" }],
    [
      "join code with SQL/URL characters",
      { join_code: "GL'1;--", guest_name: "J" },
    ],
    ["blank name", { join_code: "GL-12345", guest_name: "   " }],
    ["over-long name", { join_code: "GL-12345", guest_name: "x".repeat(101) }],
    [
      "invalid email",
      { join_code: "GL-12345", guest_name: "Jane", guest_email: "nope" },
    ],
    ["non-string name", { join_code: "GL-12345", guest_name: { $ne: null } }],
  ])("rejects %s", (_label, body) => {
    expect(normalizeGuestRequest(body).ok).toBe(false);
  });
});

describe("initialGuestStatus", () => {
  it("queues guests in waiting_room mode and admits them only in open mode", () => {
    expect(initialGuestStatus("waiting_room")).toBe("waiting");
    expect(initialGuestStatus("open")).toBe("admitted");
  });
});

describe("decideGuestToken", () => {
  const guest = (invite_status: string) => ({ role: "guest", invite_status });

  it("issues a token only after admission in waiting_room mode", () => {
    expect(decideGuestToken(liveWaitingRoom, guest("admitted"), NOW)).toBe(
      "issue",
    );
    expect(decideGuestToken(liveWaitingRoom, guest("waiting"), NOW)).toBe(
      "waiting",
    );
  });

  it("issues a token to a waiting guest when access is explicitly open", () => {
    expect(
      decideGuestToken(
        { ...liveWaitingRoom, guest_access: "open" },
        guest("waiting"),
        NOW,
      ),
    ).toBe("issue");
  });

  it("refuses a declined guest even when access is open", () => {
    expect(
      decideGuestToken(
        { ...liveWaitingRoom, guest_access: "open" },
        guest("declined"),
        NOW,
      ),
    ).toBe("declined");
  });

  it("refuses an internal attendee row presented as a guest ticket", () => {
    expect(
      decideGuestToken(
        liveWaitingRoom,
        { role: "attendee", invite_status: "admitted" },
        NOW,
      ),
    ).toBe("unavailable");
  });

  it("re-checks the meeting: an admitted guest of an ended or off meeting gets nothing", () => {
    expect(
      decideGuestToken(
        { ...liveWaitingRoom, status: "ended" },
        guest("admitted"),
        NOW,
      ),
    ).toBe("unavailable");
    expect(
      decideGuestToken(
        { ...liveWaitingRoom, guest_access: "off" },
        guest("admitted"),
        NOW,
      ),
    ).toBe("unavailable");
  });

  it("returns unavailable for an unknown participant", () => {
    expect(decideGuestToken(liveWaitingRoom, null, NOW)).toBe("unavailable");
  });
});

describe("decideMemberToken", () => {
  const base = {
    meetingStatus: "live",
    isHost: false,
    isManager: false,
    hasEffectiveMembership: true,
    participantStatus: null as string | null,
  };

  it("lets the host and meeting managers in directly", () => {
    expect(decideMemberToken({ ...base, isHost: true })).toBe("issue");
    expect(
      decideMemberToken({
        ...base,
        isManager: true,
        hasEffectiveMembership: false,
      }),
    ).toBe("issue");
  });

  it("issues a token to an admitted invitee", () => {
    expect(decideMemberToken({ ...base, participantStatus: "admitted" })).toBe(
      "issue",
    );
  });

  it.each([
    ["invited", "invited"],
    ["waiting", "waiting"],
    ["declined", "declined"],
    ["removed", "declined"],
  ])("refuses an invitee whose status is %s", (status, expected) => {
    expect(decideMemberToken({ ...base, participantStatus: status })).toBe(
      expected,
    );
  });

  it("refuses an employee who was never invited", () => {
    expect(decideMemberToken(base)).toBe("not_invited");
  });

  it("refuses a user from another tenant, even an admitted one or the host", () => {
    expect(
      decideMemberToken({
        ...base,
        hasEffectiveMembership: false,
        participantStatus: "admitted",
      }),
    ).toBe("not_member");
    expect(
      decideMemberToken({
        ...base,
        hasEffectiveMembership: false,
        isHost: true,
      }),
    ).toBe("not_member");
  });

  it("refuses everyone once the meeting has ended", () => {
    expect(
      decideMemberToken({ ...base, meetingStatus: "ended", isHost: true }),
    ).toBe("meeting_closed");
  });
});

describe("decideMemberRequest", () => {
  it("moves only an invited row to waiting", () => {
    expect(decideMemberRequest("invited")).toEqual({
      kind: "transition",
      to: "waiting",
    });
  });

  it("is idempotent for waiting and admitted rows", () => {
    expect(decideMemberRequest("waiting")).toEqual({
      kind: "unchanged",
      status: "waiting",
    });
    expect(decideMemberRequest("admitted")).toEqual({
      kind: "unchanged",
      status: "admitted",
    });
  });

  it("does not let a declined invitee re-enter the queue", () => {
    expect(decideMemberRequest("declined")).toEqual({
      kind: "rejected",
      status: "declined",
    });
  });
});

describe("decideAdmission", () => {
  it("admits or declines a waiting participant", () => {
    expect(decideAdmission("waiting", "admit")).toBe("admitted");
    expect(decideAdmission("waiting", "decline")).toBe("declined");
  });

  it.each(["invited", "declined", "admitted"])(
    "refuses to change a %s participant",
    (status) => {
      expect(decideAdmission(status, "admit")).toBeNull();
    },
  );

  it("rejects an unknown action", () => {
    expect(decideAdmission("waiting", "promote")).toBeNull();
  });
});

describe("isMembershipEffective", () => {
  it("requires an active status inside the effective window", () => {
    expect(isMembershipEffective({ status: "active" }, NOW)).toBe(true);
    expect(isMembershipEffective({ status: "suspended" }, NOW)).toBe(false);
    expect(
      isMembershipEffective(
        { status: "active", effective_from: "2026-12-18T00:00:00Z" },
        NOW,
      ),
    ).toBe(false);
    expect(
      isMembershipEffective(
        { status: "active", effective_to: "2026-12-17T10:00:00Z" },
        NOW,
      ),
    ).toBe(false);
    expect(isMembershipEffective(null, NOW)).toBe(false);
  });
});

describe("input parsers", () => {
  it("parses positive integer meeting ids only", () => {
    expect(parseMeetingId("42")).toBe(42);
    expect(parseMeetingId(42)).toBe(42);
    expect(parseMeetingId("0")).toBeNull();
    expect(parseMeetingId("1 or 1=1")).toBeNull();
    expect(parseMeetingId(undefined)).toBeNull();
  });

  it("dedupes invite user ids and rejects malformed or oversized lists", () => {
    expect(parseInviteUserIds([UUID_A, UUID_A.toUpperCase(), UUID_B])).toEqual([
      UUID_A,
      UUID_B,
    ]);
    expect(parseInviteUserIds([])).toBeNull();
    expect(parseInviteUserIds([UUID_A, "not-a-uuid"])).toBeNull();
    expect(parseInviteUserIds(Array(51).fill(UUID_A))).toBeNull();
  });
});
