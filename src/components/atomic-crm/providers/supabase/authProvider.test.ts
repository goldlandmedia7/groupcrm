import { describe, expect, it, vi } from "vitest";
import { getAuthProvider } from "./authProvider";
import { getSupabaseClient } from "./supabase";
import { getIsInitialized } from "../commons/authSession";

// Mock the supabase client
vi.mock("./supabase", () => ({
  getSupabaseClient: vi.fn(),
}));

const mockSupabaseClient = getSupabaseClient() as any;

describe("Auth Provider Fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mock localStorage
    const storage: Storage = {
      getItem: vi.fn(),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
      key: vi.fn(),
      length: 0,
    };
    Object.defineProperty(global, "localStorage", {
      writable: true,
      value: storage,
    });
  });

  describe("getIsInitialized", () => {
    it("returns cached value when available", async () => {
      (mockSupabaseClient.from as any).mockResolvedValueOnce({
        data: { at: () => [{ is_initialized: 1 }] },
      });

      const result = await getIsInitialized();
      expect(result).toBe(true);
    });

    it("returns false when init_state has no data", async () => {
      (mockSupabaseClient.from as any).mockResolvedValueOnce({
        data: { at: () => [] },
      });

      const result = await getIsInitialized();
      expect(result).toBe(false);
    });

    it("falls back to session check when init_state query fails", async () => {
      (mockSupabaseClient.from as any).mockRejectedValueOnce(
        new Error("Table not found"),
      );
      (mockSupabaseClient.auth.getSession as any).mockResolvedValueOnce({
        data: { session: { user: { id: "test", email: "test@example.com" } } },
      });

      const result = await getIsInitialized();
      expect(result).toBe(true);
    });

    it("returns false when no session available", async () => {
      (mockSupabaseClient.from as any).mockRejectedValueOnce(
        new Error("Table not found"),
      );
      (mockSupabaseClient.auth.getSession as any).mockResolvedValueOnce({
        data: { session: null },
      });

      const result = await getIsInitialized();
      expect(result).toBe(false);
    });
  });

  describe("AuthProvider checkAuth", () => {
    it("refreshes session on 401 and keeps user logged in", async () => {
      const authProvider = getAuthProvider();

      (authProvider.checkError as any).mockResolvedValueOnce(undefined);

      // Mock session refresh
      (getSupabaseClient().auth.refreshSession as any).mockResolvedValueOnce({
        data: { session: { user: { id: "test" } } },
        error: null,
      });

      // Should not throw when session can be refreshed
      await expect(authProvider.checkAuth({})).resolves.toBeUndefined();
    });

    it("logs out when session refresh fails", async () => {
      const authProvider = getAuthProvider();

      (authProvider.checkError as any).mockResolvedValueOnce(undefined);

      // Mock session refresh failure
      (getSupabaseClient().auth.refreshSession as any).mockResolvedValueOnce({
        data: null,
        error: new Error("Refresh failed"),
      });

      // Should throw redirectTo login
      await expect(authProvider.checkAuth({})).rejects.toMatchObject({
        redirectTo: "/login",
      });
    });
  });
});
