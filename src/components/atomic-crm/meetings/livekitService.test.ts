import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchMeetingLiveKitToken,
  LiveKitConfigError,
  moderateMeeting,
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
