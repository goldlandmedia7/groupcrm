import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAuthProvider,
  getIsInitialized,
  loadSaleProfile,
} from "./authProvider";

const mockSupabaseClient = vi.hoisted(() => ({
  from: vi.fn(),
  auth: {
    getSession: vi.fn(),
    refreshSession: vi.fn(),
    signOut: vi.fn(),
  },
  rpc: vi.fn(),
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

  it("loads tenant memberships separately from sales and resolves legacy role columns", async () => {
    const calls: string[] = [];
    mockSupabaseClient.from.mockImplementation((table: string) => {
      calls.push(table);
      if (table === "sales") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 17,
                  first_name: "A",
                  last_name: "B",
                  administrator: false,
                  disabled: false,
                },
                error: null,
              }),
            })),
          })),
        };
      }
      if (table === "tenant_memberships") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: [{ role_id: 3, status: "active", tenant_id: 1 }],
              error: null,
            }),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: [{ id: 3, name: "Designer" }],
            error: null,
          }),
        })),
      };
    });

    const result = await loadSaleProfile("user-1");

    expect(calls).toEqual(["sales", "tenant_memberships", "roles"]);
    expect(result.sale).toMatchObject({
      role_key: "designer",
      role_name: "Designer",
      tenant_ids: [1],
      tenant_memberships: [
        {
          role_id: 3,
          status: "active",
          tenant_id: 1,
          roles: [{ key: "designer", label: "Designer" }],
        },
      ],
    });
  });

  it("enforces the role resource map instead of allowing every authenticated route", async () => {
    const authProvider = getAuthProvider();
    mockSupabaseClient.auth.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: "user-1" } } },
      error: null,
    });
    mockSupabaseClient.from.mockImplementation((table: string) => {
      if (table === "sales") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 17,
                  first_name: "A",
                  last_name: "B",
                  disabled: false,
                },
                error: null,
              }),
            })),
          })),
        };
      }
      if (table === "tenant_memberships") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: [{ role_id: 3, status: "active", tenant_id: 1 }],
              error: null,
            }),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: [{ id: 3, name: "Designer" }],
            error: null,
          }),
        })),
      };
    });

    await expect(
      authProvider.canAccess?.({ resource: "sales", action: "list" }),
    ).resolves.toBe(false);
  });

  it("uses the database permission decision for CRM route access", async () => {
    const authProvider = getAuthProvider();
    mockSupabaseClient.auth.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: "user-1" } } },
      error: null,
    });
    mockSupabaseClient.from.mockImplementation((table: string) => {
      if (table === "sales") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 17,
                  user_id: "user-1",
                  first_name: "A",
                  last_name: "B",
                  disabled: false,
                  status: "active",
                },
                error: null,
              }),
            })),
          })),
        };
      }
      if (table === "tenant_memberships") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: [{ tenant_id: 2, status: "active", is_default: true }],
              error: null,
            }),
          })),
        };
      }
      return { select: vi.fn() };
    });
    mockSupabaseClient.rpc.mockResolvedValueOnce({ data: true, error: null });

    await expect(
      authProvider.canAccess?.({ resource: "projects", action: "edit" }),
    ).resolves.toBe(true);
    expect(mockSupabaseClient.rpc).toHaveBeenCalledWith("crm_has_permission", {
      _user_id: "user-1",
      _permission_key: "projects.edit",
      _tenant_id: 2,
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
