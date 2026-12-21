import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type * as LifecycleModule from "./lifecycleApi";
import { permissionsToRequest } from "./lifecycleApi";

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
  getSupabaseClient: () => ({
    from: () => ({
      select: () => ({
        order: () =>
          Promise.resolve({
            data: [
              { permission_key: "deals.export" },
              { permission_key: "deals.list" },
              { permission_key: "invoices.list" },
            ],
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

describe("permissionsToRequest", () => {
  it("offers only what the person lacks in that company", () => {
    const held = [
      { tenant_id: 3, permission_key: "deals.list" },
      { tenant_id: 1, permission_key: "invoices.list" },
    ];

    expect(
      permissionsToRequest(["deals.list", "invoices.list"], held, 3),
    ).toEqual(["invoices.list"]);
  });

  it("treats a group-wide grant as held in every company", () => {
    const held = [{ tenant_id: null, permission_key: "deals.list" }];

    expect(permissionsToRequest(["deals.list"], held, 2)).toEqual([]);
  });
});

describe("RequestAccessPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listAccessRequests.mockResolvedValue([]);
    api.listMyPermissions.mockResolvedValue([
      { tenant_id: 3, permission_key: "deals.list" },
    ]);
    api.requestAccess.mockResolvedValue(46);
  });

  it("lists only access the person does not have and sends the request", async () => {
    const screen = await render(
      <StoryWrapper>
        <RequestAccessPage />
      </StoryWrapper>,
    );
    const access = screen.getByLabelText("Access needed *");

    await expect
      .element(access.getByRole("option", { name: "Invoices · list" }))
      .toBeInTheDocument();
    expect(
      access.getByRole("option", { name: "Deals · list" }).query(),
    ).toBeNull();

    await access.selectOptions("invoices.list");
    await screen
      .getByLabelText("Why do you need it? *")
      .fill("Need it to follow up site payments");
    await screen.getByRole("button", { name: "Send request" }).click();

    await expect.element(screen.getByText(/Request sent/)).toBeVisible();
    expect(api.requestAccess).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 3, permissionKey: "invoices.list" }),
    );
  });
});
