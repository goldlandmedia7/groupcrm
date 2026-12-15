import { describe, expect, it, vi } from "vitest";

import { getDataProvider } from "./dataProvider";

const rpc = vi.fn();
const providerGetList = vi.fn();
const providerCreate = vi.fn();

vi.mock("./supabase", () => ({
  getSupabaseClient: () => ({ rpc }),
}));

vi.mock("ra-supabase-core", () => ({
  supabaseDataProvider: () => ({
    getList: providerGetList,
    getOne: vi.fn(),
    getMany: vi.fn(),
    getManyReference: vi.fn(),
    create: providerCreate,
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
  }),
}));

vi.stubEnv("VITE_SUPABASE_URL", "http://localhost:54321");
vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "test-key");

describe("globalSearch", () => {
  it("rejects with the HTTP status so an expired session logs out", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "PGRST303", message: "JWT expired" },
      status: 401,
    });

    await expect(
      getDataProvider().globalSearch("acme", ["companies"], 10),
    ).rejects.toMatchObject({ status: 401 });
  });
});

describe("legacy companies resource mapping", () => {
  it("reads organizations for companies list requests", async () => {
    providerGetList.mockResolvedValue({ data: [], total: 0 });

    await getDataProvider().getList("companies", {} as never);

    expect(providerGetList).toHaveBeenCalledWith("organizations", {});
  });

  it("writes organizations for companies create requests", async () => {
    providerCreate.mockResolvedValue({ data: { id: 1 } });
    const params = { data: { name: "Client" } };

    await getDataProvider().create("companies", params as never);

    expect(providerCreate).toHaveBeenCalledWith("organizations", params);
  });
});
