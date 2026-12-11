import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthProvider, getIsInitialized } from "./authProvider";

const mockSupabaseClient = vi.hoisted(() => ({
  from: vi.fn(),
  auth: {
    getSession: vi.fn(),
    refreshSession: vi.fn(),
    signOut: vi.fn(),
  },
}));

vi.mock("./supabase", () => ({
  getSupabaseClient: () => mockSupabaseClient,
}));

describe("Auth Provider Fixes", () => {
  let storage: Storage;

  beforeEach(() => {
    vi.clearAllMocks();
    storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
      key: vi.fn(),
      length: 0,
    };
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      writable: true,
      value: storage,
    });
  });

  describe("getIsInitialized", () => {
    it("returns cached value when available", async () => {
      vi.mocked(storage.getItem).mockReturnValueOnce("true");

      const result = await getIsInitialized();
      expect(result).toBe(true);
      expect(mockSupabaseClient.from).not.toHaveBeenCalled();
    });

    it("returns false when init_state has no data", async () => {
      mockSupabaseClient.from.mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      });

      const result = await getIsInitialized();
      expect(result).toBe(false);
    });

    it("falls back to the session when init_state returns a network error", async () => {
      mockSupabaseClient.from.mockReturnValue({
        select: vi.fn().mockResolvedValue({
          data: null,
          error: new Error("Connection closed"),
        }),
      });
      mockSupabaseClient.auth.getSession.mockResolvedValueOnce({
        data: { session: { user: { id: "user-1" } } },
        error: null,
      });

      const result = await getIsInitialized();
      expect(result).toBe(true);
    });

    it("returns false when no session available", async () => {
      mockSupabaseClient.from.mockReturnValue({
        select: vi.fn().mockResolvedValue({
          data: null,
          error: new Error("Connection closed"),
        }),
      });
      mockSupabaseClient.auth.getSession.mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });

      const result = await getIsInitialized();
      expect(result).toBe(false);
    });
  });

  describe("AuthProvider checkAuth", () => {
    it("keeps an active session without querying init_state", async () => {
      const authProvider = getAuthProvider();
      mockSupabaseClient.auth.getSession.mockResolvedValueOnce({
        data: { session: { user: { id: "test" } } },
        error: null,
      });

      await expect(authProvider.checkAuth({})).resolves.toBeUndefined();
      expect(mockSupabaseClient.from).not.toHaveBeenCalled();
    });

    it("redirects to login when the session is missing and setup is complete", async () => {
      const authProvider = getAuthProvider();
      mockSupabaseClient.auth.getSession.mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });
      mockSupabaseClient.auth.refreshSession.mockResolvedValueOnce({
        data: null,
        error: new Error("Refresh failed"),
      });
      mockSupabaseClient.from.mockReturnValue({
        select: vi.fn().mockResolvedValue({
          data: [{ is_initialized: 1 }],
          error: null,
        }),
      });

      await expect(authProvider.checkAuth({})).rejects.toMatchObject({
        redirectTo: "/login",
      });
    });
  });
});
