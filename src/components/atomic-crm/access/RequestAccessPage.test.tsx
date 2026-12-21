import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type * as LifecycleModule from "./lifecycleApi";
import { tasksToRequest, type AccessTask } from "./accessTasks";
import { permissionName } from "./permissionNames";

const TASKS: AccessTask[] = vi.hoisted(() => [
  {
    task_key: "deals.list",
    label: "See leads",
    area: "Sales",
    includes: ["deals.list", "deals.show"],
    sort_order: 10,
  },
  {
    task_key: "quotes.list",
    label: "See quotations",
    area: "Quotes and invoices",
    includes: ["quotes.list", "quotations.show"],
    sort_order: 60,
  },
  {
    task_key: "invoices.list",
    label: "See invoices",
    area: "Quotes and invoices",
    includes: ["invoices.list", "invoices.show"],
    sort_order: 70,
  },
]);

const api = vi.hoisted(() => ({
  requestAccess: vi.fn(),
  listAccessRequests: vi.fn(),
  listMyPermissions: vi.fn(),
  cancelAccessRequest: vi.fn(),
  subscribeToAccessRequests: vi.fn(() => () => undefined),
}));

vi.mock("./lifecycleApi", async (importOriginal) => ({
  ...(await importOriginal<typeof LifecycleModule>()),
  ...api,
}));

vi.mock("../meetings/livekitService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isSupabaseBackendAvailable: () => true,
}));

vi.mock("../providers/supabase/supabase", () => ({
  // access_tasks is the only table this page reads directly.
  getSupabaseClient: () => ({
    from: () => ({
      select: () => ({
        order: () =>
          Promise.resolve({
            data: TASKS,
            error: null,
          }),
      }),
    }),
  }),
}));

vi.mock("@/hooks/useTenant", async (importOriginal) => {
  const casavera = {
    id: "3",
    name: "Casavera",
    legal_name: "Casavera Interiors LLC",
    tenant_id: 3,
  };
  return {
    ...(await importOriginal<object>()),
    useActiveTenant: () => ({ tenant: casavera, tenants: [casavera] }),
  };
});

vi.mock("../providers/commons/canAccess", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAuthUserId: () => "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
}));

import { RequestAccessPage } from "./RequestAccessPage";

describe("tasksToRequest", () => {
  it("offers a task until every permission in it is held in that company", () => {
    const held = [
      { tenant_id: 3, permission_key: "deals.list" },
      { tenant_id: 3, permission_key: "deals.show" },
      { tenant_id: 3, permission_key: "quotes.list" },
      { tenant_id: 1, permission_key: "invoices.list" },
    ];

    expect(tasksToRequest(TASKS, held, 3).map((task) => task.label)).toEqual([
      "See quotations",
      "See invoices",
    ]);
  });

  it("treats a group-wide grant as held in every company", () => {
    const held = [
      { tenant_id: null, permission_key: "deals.list" },
      { tenant_id: null, permission_key: "deals.show" },
    ];

    expect(tasksToRequest(TASKS.slice(0, 1), held, 2)).toEqual([]);
  });
});

describe("permissionName", () => {
  it("names permissions the way the menu does", () => {
    expect(permissionName("deals.list")).toBe("Leads · See list");
    expect(permissionName("companies.create")).toBe("Organizations · Add");
    expect(permissionName("my-day.view")).toBe("My Day · View records");
  });
});

describe("RequestAccessPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listAccessRequests.mockResolvedValue([]);
    api.listMyPermissions.mockResolvedValue([
      { tenant_id: 3, permission_key: "deals.list" },
      { tenant_id: 3, permission_key: "deals.show" },
    ]);
    api.requestAccess.mockResolvedValue(46);
  });

  it("offers plain tasks grouped by area, hides ones already held, and sends the request", async () => {
    const screen = await render(
      <StoryWrapper>
        <RequestAccessPage />
      </StoryWrapper>,
    );
    const access = screen.getByLabelText("What do you need to do? *");

    await expect
      .element(access.getByRole("option", { name: "See invoices" }))
      .toBeInTheDocument();
    expect(
      access.getByRole("option", { name: "See leads" }).query(),
    ).toBeNull();
    expect(
      access.element().querySelector('optgroup[label="Quotes and invoices"]'),
    ).not.toBeNull();

    await access.selectOptions("invoices.list");
    await expect
      .element(
        screen.getByText("Includes: Invoices · See list, Invoices · Open"),
      )
      .toBeVisible();
    await screen
      .getByLabelText("Why do you need it? *")
      .fill("Need it to follow up site payments");
    await screen.getByRole("button", { name: "Send request" }).click();

    await expect.element(screen.getByText(/Request sent/)).toBeVisible();
    expect(api.requestAccess).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 3, permissionKey: "invoices.list" }),
    );
  });

  it("shows past requests by their task name", async () => {
    api.listAccessRequests.mockResolvedValue([
      {
        id: 7,
        requester_user_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        tenant_id: 3,
        permission_key: "quotes.list",
        reason: "Follow up quotes",
        status: "approved",
        requested_until: null,
        decided_by: null,
        decided_at: null,
        decision_note: null,
        granted_until: null,
        created_at: "2026-12-20T08:00:00Z",
      },
    ]);
    const screen = await render(
      <StoryWrapper>
        <RequestAccessPage />
      </StoryWrapper>,
    );

    const mine = screen.getByRole("region", { name: "My requests" });
    await expect.element(mine.getByText("See quotations")).toBeVisible();
    expect(mine.getByText("quotes.list").query()).toBeNull();
  });
});
