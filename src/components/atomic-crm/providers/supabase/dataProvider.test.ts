import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDataProvider } from "./dataProvider";

const rpc = vi.fn();
const invoke = vi.fn();
const provider = {
  getList: vi.fn(),
  getOne: vi.fn(),
  getMany: vi.fn(),
  getManyReference: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  delete: vi.fn(),
  deleteMany: vi.fn(),
};

vi.mock("./supabase", () => ({
  getSupabaseClient: () => ({ rpc, functions: { invoke } }),
}));

vi.mock("ra-supabase-core", () => ({
  supabaseDataProvider: () => provider,
  supabaseAuthProvider: () => ({}),
}));

vi.stubEnv("VITE_SUPABASE_URL", "http://localhost:54321");
vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "test-key");

const listParams = (filter: Record<string, unknown> = {}) => ({
  filter,
  pagination: { page: 1, perPage: 25 },
  sort: { field: "id", order: "ASC" as const },
});

beforeEach(() => {
  vi.clearAllMocks();
  provider.getList.mockResolvedValue({ data: [], total: 0 });
});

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

describe("resource mapping", () => {
  it("lists contacts from the summary view so task and last-seen filters work", async () => {
    await getDataProvider().getList(
      "contacts",
      listParams({ "nb_tasks@gt": 0, status: "warm" }),
    );

    expect(provider.getList).toHaveBeenCalledWith(
      "contacts_summary",
      expect.objectContaining({
        filter: { "nb_tasks@gt": 0, status: "warm" },
      }),
    );
  });

  it("reads companies from the summary view and writes the organizations table", async () => {
    provider.create.mockResolvedValue({ data: { id: 1 } });

    await getDataProvider().getList("companies", listParams());
    await getDataProvider().create("companies", { data: { name: "Client" } });

    expect(provider.getList).toHaveBeenCalledWith(
      "companies_summary",
      expect.anything(),
    );
    expect(provider.create).toHaveBeenCalledWith(
      "organizations",
      expect.objectContaining({
        data: expect.objectContaining({ name: "Client" }),
      }),
    );
  });

  it("turns a search box query into ilike filters instead of a raw q column", async () => {
    await getDataProvider().getList("contacts", listParams({ q: "ada" }));

    const [, params] = provider.getList.mock.calls[0];
    expect(params.filter).not.toHaveProperty("q");
    expect(params.filter["@or"]).toMatchObject({
      "first_name@ilike": "ada",
      "email_fts@ilike": "ada",
      "phone_fts@ilike": "ada",
    });
  });

  it("exposes activity note columns with the names the activity feed reads", async () => {
    provider.getList.mockResolvedValue({
      data: [{ id: 1, contact_note: { text: "hi" }, deal_note: null }],
      total: 1,
    });

    const { data } = await getDataProvider().getList(
      "activity_log",
      listParams(),
    );

    expect(data[0]).toEqual({
      id: 1,
      contactNote: { text: "hi" },
      dealNote: undefined,
    });
  });
});

describe("custom methods used by the screens", () => {
  it("implements every method the profile, users, deals and settings screens call", () => {
    const dataProvider = getDataProvider();

    for (const method of [
      "signUp",
      "salesCreate",
      "salesUpdate",
      "updatePassword",
      "unarchiveDeal",
      "isInitialized",
      "mergeContacts",
      "getConfiguration",
      "updateConfiguration",
    ] as const) {
      expect(typeof dataProvider[method]).toBe("function");
    }
  });

  it("shows the server's reason when a user update is refused", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: {
        context: new Response(
          JSON.stringify({ message: "Only administrators can do this." }),
          { status: 403 },
        ),
      },
    });

    await expect(
      getDataProvider().salesUpdate(4, { first_name: "Ada" }),
    ).rejects.toMatchObject({
      message: "Only administrators can do this.",
      status: 403,
    });
    expect(invoke).toHaveBeenCalledWith("users", {
      method: "PATCH",
      body: expect.objectContaining({ sales_id: 4, first_name: "Ada" }),
    });
  });

  it("sends the merge to the merge_contacts function", async () => {
    invoke.mockResolvedValue({ data: { success: true }, error: null });

    await getDataProvider().mergeContacts(2, 9);

    expect(invoke).toHaveBeenCalledWith("merge_contacts", {
      method: "POST",
      body: { loserId: 2, winnerId: 9 },
    });
  });

  it("loads the saved configuration", async () => {
    provider.getOne.mockResolvedValue({
      data: { id: 1, config: { title: "Group CRM" } },
    });

    await expect(getDataProvider().getConfiguration()).resolves.toEqual({
      title: "Group CRM",
    });
  });
});
