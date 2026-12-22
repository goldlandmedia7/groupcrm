import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAuthProvider,
  getIsInitialized,
  loadSaleProfile,
} from "./authProvider";
import { clearPermissionCache } from "./permissions";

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

  it("identifies the user by their numeric sales id, keeping the sign-in UUID apart", async () => {
    const authUuid = "bd71d520-2aa7-438a-9128-7b123e15b362";
    const user = { id: authUuid, email: "qa@example.com" };
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: { user } },
      error: null,
    });
    // ra-supabase-core checks the user before calling our getIdentity.
    (mockSupabaseClient.auth as Record<string, unknown>).getUser = vi
      .fn()
      .mockResolvedValue({ data: { user }, error: null });
    mockSupabaseClient.from.mockImplementation((table: string) => {
      if (table === "sales") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 42,
                  user_id: authUuid,
                  first_name: "Quality",
                  last_name: "Assurance",
                  administrator: true,
                  disabled: false,
                },
                error: null,
              }),
            })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        })),
      };
    });

    const identity = await getAuthProvider().getIdentity?.();

    // sales_id / owner_id are bigint columns: a UUID here made saving a
    // contact, a note or an imported lead fail with
    // 'invalid input syntax for type bigint'.
    expect(identity).toMatchObject({
      id: 42,
      user_id: authUuid,
      fullName: "Quality Assurance",
    });
  });

  describe("canAccess", () => {
    const mockProfile = (
      sale: Record<string, unknown>,
      memberships: Array<Record<string, unknown>>,
    ) => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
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
                    ...sale,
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
              eq: vi.fn().mockResolvedValue({ data: memberships, error: null }),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        };
      });
    };

    const selectCompany = (companyId: string | null) => {
      vi.mocked(storage.getItem).mockImplementation((key: string) =>
        key === "atomic-crm-active-tenant" ? companyId : null,
      );
    };

    const memberships = [
      { tenant_id: 1, status: "active", is_default: true },
      { tenant_id: 2, status: "active", is_default: false },
    ];

    beforeEach(() => {
      clearPermissionCache();
    });

    it("answers from the server permission set of the selected company", async () => {
      mockProfile({}, memberships);
      mockSupabaseClient.rpc.mockResolvedValue({
        data: [
          { tenant_id: 1, permission_key: "projects.list" },
          { tenant_id: 2, permission_key: "projects.edit" },
        ],
        error: null,
      });
      selectCompany("abbadi");
      const authProvider = getAuthProvider();

      await expect(
        authProvider.canAccess?.({ resource: "projects", action: "edit" }),
      ).resolves.toBe(true);
      await expect(
        authProvider.canAccess?.({ resource: "projects", action: "list" }),
      ).resolves.toBe(false);
      expect(mockSupabaseClient.rpc).toHaveBeenCalledTimes(1);
      expect(mockSupabaseClient.rpc).toHaveBeenCalledWith("crm_my_permissions");
    });

    it("uses the default company in the group overview", async () => {
      mockProfile({}, memberships);
      mockSupabaseClient.rpc.mockResolvedValue({
        data: [{ tenant_id: 1, permission_key: "projects.list" }],
        error: null,
      });
      selectCompany("group");

      await expect(
        getAuthProvider().canAccess?.({ resource: "projects", action: "list" }),
      ).resolves.toBe(true);
    });

    it("ignores a selected company the user does not belong to", async () => {
      mockProfile({}, memberships);
      mockSupabaseClient.rpc.mockResolvedValue({
        data: [{ tenant_id: 3, permission_key: "projects.list" }],
        error: null,
      });
      selectCompany("casavera");

      await expect(
        getAuthProvider().canAccess?.({ resource: "projects", action: "list" }),
      ).resolves.toBe(false);
    });

    it("denies instead of falling back to the role map when the permission lookup fails", async () => {
      mockProfile({ role_name: "Managing Director" }, memberships);
      mockSupabaseClient.rpc.mockResolvedValue({
        data: null,
        error: { message: "network down" },
      });
      vi.spyOn(console, "error").mockImplementation(() => {});

      await expect(
        getAuthProvider().canAccess?.({ resource: "deals", action: "list" }),
      ).resolves.toBe(false);
    });

    it("denies a profile without a linked sign-in or a disabled profile", async () => {
      mockProfile({ user_id: null }, memberships);
      await expect(
        getAuthProvider().canAccess?.({ resource: "deals", action: "list" }),
      ).resolves.toBe(false);

      mockProfile({ disabled: true }, memberships);
      await expect(
        getAuthProvider().canAccess?.({ resource: "deals", action: "list" }),
      ).resolves.toBe(false);
      expect(mockSupabaseClient.rpc).not.toHaveBeenCalled();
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
