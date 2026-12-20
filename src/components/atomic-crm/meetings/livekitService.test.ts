import { afterEach, describe, expect, it, vi } from "vitest";
import { FunctionsHttpError } from "@supabase/supabase-js";
import {
  fetchMeetingLiveKitToken,
  inviteMeetingMembers,
  LiveKitConfigError,
  MeetingAccessError,
  moderateMeeting,
  pollGuestLiveKitToken,
  requestMeetingEntry,
} from "./livekitService";

const mockSupabase = vi.hoisted(() => ({
  auth: { getSession: vi.fn() },
  functions: { invoke: vi.fn() },
}));

vi.mock("../providers/supabase/supabase", () => ({
  getSupabaseClient: () => mockSupabase,
}));

describe("fetchMeetingLiveKitToken", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("requests a server-minted token for the selected meeting", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://crm.example.test");
    vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "public-key");
    const connection = {
      url: "wss://crm.livekit.cloud",
      room: "GL-ROOM-123",
      token: "server-token",
      expires_at: "2027-01-01T00:00:00.000Z",
      meeting_id: "123",
    };
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { id: "user-1" } } },
      error: null,
    });
    mockSupabase.functions.invoke.mockResolvedValue({
      data: connection,
      error: null,
    });

    await expect(fetchMeetingLiveKitToken(123)).resolves.toEqual(connection);
    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "meeting-token",
      { method: "POST", body: { meeting_id: "123" } },
    );
  });

  it("does not mint a token when the meeting-token function fails", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://crm.example.test");
    vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "public-key");
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { id: "user-1" } } },
      error: null,
    });
    mockSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: new Error("LiveKit credentials are missing"),
    });

    await expect(fetchMeetingLiveKitToken("123")).rejects.toThrow(
      "LiveKit credentials are missing",
    );
  });

  it("requires a signed-in user before requesting a room token", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://crm.example.test");
    vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "public-key");
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    await expect(fetchMeetingLiveKitToken("123")).rejects.toBeInstanceOf(
      LiveKitConfigError,
    );
    expect(mockSupabase.functions.invoke).not.toHaveBeenCalled();
  });

  it("routes host moderation through the server function", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://crm.example.test");
    vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "public-key");
    mockSupabase.functions.invoke.mockResolvedValue({
      data: { ok: true },
      error: null,
    });

    await moderateMeeting(123, "remove_participant", "remote-user");

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "meeting-moderate",
      {
        method: "POST",
        body: {
          meeting_id: "123",
          action: "remove_participant",
          participant_identity: "remote-user",
        },
      },
    );
  });
});

const stubBackend = () => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://crm.example.test");
  vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "public-key");
};

const httpError = (status: number, body: Record<string, unknown>) =>
  new FunctionsHttpError(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );

describe("meeting admission service", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("shows the server's reason when ending the room fails instead of a generic error", async () => {
    // Arrange
    stubBackend();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: httpError(502, {
        message: "The video service rejected the request",
      }),
    });

    // Act
    const ending = moderateMeeting(10, "end_room");

    // Assert
    await expect(ending).rejects.toThrow(
      "The video service rejected the request",
    );
  });

  it("surfaces the server's refusal reason when a waiting user asks for a token", async () => {
    stubBackend();
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { id: "user-1" } } },
      error: null,
    });
    mockSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: httpError(403, {
        status: "waiting",
        message: "Waiting for the host to admit you",
      }),
    });

    const failure = await fetchMeetingLiveKitToken(7).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(MeetingAccessError);
    expect(failure).toMatchObject({
      status: "waiting",
      httpStatus: 403,
      message: "Waiting for the host to admit you",
    });
  });

  it("sends invitations and an entry request with ids as the server expects", async () => {
    stubBackend();
    mockSupabase.functions.invoke
      .mockResolvedValueOnce({
        data: { invited: ["u1"], already_invited: [], not_eligible: [] },
        error: null,
      })
      .mockResolvedValueOnce({ data: { status: "waiting" }, error: null });

    await expect(inviteMeetingMembers(7, ["u1"])).resolves.toMatchObject({
      invited: ["u1"],
    });
    await expect(requestMeetingEntry(7)).resolves.toEqual({
      status: "waiting",
    });

    expect(mockSupabase.functions.invoke).toHaveBeenNthCalledWith(
      1,
      "meeting-invite",
      { method: "POST", body: { meeting_id: "7", user_ids: ["u1"] } },
    );
    expect(mockSupabase.functions.invoke).toHaveBeenNthCalledWith(
      2,
      "meeting-member-request",
      { method: "POST", body: { meeting_id: "7" } },
    );
  });

  it("maps guest poll responses to waiting, declined and unavailable", async () => {
    stubBackend();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 202 }))
      .mockResolvedValueOnce(new Response("{}", { status: 403 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ message: "This meeting is unavailable" }),
          { status: 404 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(pollGuestLiveKitToken("7", "p-1")).resolves.toMatchObject({
      status: "waiting",
    });
    await expect(pollGuestLiveKitToken("7", "p-1")).resolves.toMatchObject({
      status: "declined",
    });
    await expect(pollGuestLiveKitToken("7", "p-1")).rejects.toMatchObject({
      httpStatus: 404,
      message: "This meeting is unavailable",
    });
    // The guest call carries only the publishable key, never a session token.
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers).toEqual({
      "Content-Type": "application/json",
      apikey: "public-key",
    });
  });
});
