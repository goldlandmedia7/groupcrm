import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";

const edge = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("../providers/supabase/invokeEdgeFunction", () => ({
  invokeEdgeFunction: (_name: string, body: { action: string }) =>
    edge.invoke(body.action, body),
}));

import { UserAccessPage } from "./UserAccessPage";

const ROLE = {
  id: 4,
  role_key: "site_lead",
  label: "Site lead",
  description: "Runs site work",
  tenant_id: 1,
  is_system: false,
  permissions: [
    { permission_key: "projects.list", allowed: true, data_scope: "tenant" },
  ],
};

const PERMISSIONS = [
  {
    permission_key: "projects.list",
    module: "projects",
    action: "list",
    description: "",
  },
  {
    permission_key: "projects.create",
    module: "projects",
    action: "create",
    description: "",
  },
];

function mockServer(
  overrides: Partial<Record<string, () => Promise<unknown>>> = {},
) {
  edge.invoke.mockImplementation((action: string) => {
    if (overrides[action]) return overrides[action]!();
    switch (action) {
      case "context":
        return Promise.resolve({
          actor_user_id: "00000000-0000-4000-8000-000000000001",
          tenants: [{ id: 1, name: "Goldland Contracting LLC" }],
          default_tenant_id: 1,
          can_manage_roles: true,
        });
      case "list_users":
        return Promise.resolve({
          data: [
            {
              user_id: "00000000-0000-4000-8000-000000000002",
              first_name: "Mariam",
              last_name: "Haddad-Al-Mansouri",
              email: "mariam.haddad.al.mansouri@example.com",
              status: "active",
              administrator: false,
              designation: "Senior quantity surveyor",
              memberships: [
                {
                  tenant_id: 1,
                  is_default: true,
                  access_role_id: 4,
                  access_role: { label: "Site lead", role_key: "site_lead" },
                },
              ],
            },
          ],
        });
      case "list_roles":
        return Promise.resolve({ roles: [ROLE], permissions: PERMISSIONS });
      case "list_audit":
        return Promise.resolve({ data: [] });
      default:
        return Promise.reject(new Error(`unexpected action ${action}`));
    }
  });
}

describe("UserAccessPage", () => {
  beforeEach(() => {
    edge.invoke.mockReset();
  });

  it("fits a 375px phone screen with tappable user actions", async () => {
    await page.viewport(375, 812);
    mockServer();
    const screen = await render(<UserAccessPage />);

    await expect
      .element(screen.getByText("Mariam Haddad-Al-Mansouri"))
      .toBeVisible();
    const manage = screen.getByRole("button", { name: "Manage access" });
    await expect.element(manage).toBeVisible();

    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(375);
    expect(
      manage.element().getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(40);
  });

  it("shows the server's reason when access management is refused", async () => {
    mockServer({
      list_users: () =>
        Promise.reject(
          new Error(
            "Your session is invalid or has expired. Please sign in again.",
          ),
        ),
    });
    const screen = await render(<UserAccessPage />);

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "Your session is invalid or has expired. Please sign in again.",
      );
  });

  it("edits role permissions in a dialog that Escape closes", async () => {
    await page.viewport(375, 812);
    mockServer();
    const screen = await render(<UserAccessPage />);

    await screen.getByRole("button", { name: "Roles & permissions" }).click();
    await screen.getByRole("button", { name: "Edit permissions" }).click();

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    await expect
      .element(dialog.getByRole("checkbox", { name: "Allow projects.list" }))
      .toBeChecked();
    await expect
      .element(dialog.getByRole("checkbox", { name: "Allow projects.create" }))
      .not.toBeChecked();

    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
  });
  it("saves an Own + team record scope chosen for a module", async () => {
    mockServer({ save_role: () => Promise.resolve({ ok: true }) });
    const screen = await render(<UserAccessPage />);

    await screen.getByRole("button", { name: "Roles & permissions" }).click();
    await screen.getByRole("button", { name: "Edit permissions" }).click();
    const dialog = screen.getByRole("dialog");
    const scope = dialog.getByRole("combobox", {
      name: "projects records visible",
    });
    await expect.element(scope).toHaveValue("tenant");

    await scope.selectOptions("Own + team");
    await dialog.getByRole("button", { name: "Save role" }).click();

    await expect
      .poll(() =>
        edge.invoke.mock.calls.some(([action]) => action === "save_role"),
      )
      .toBe(true);
    const [, body] = edge.invoke.mock.calls.find(
      ([action]) => action === "save_role",
    )!;
    expect(body.permissions).toEqual([
      { permission_key: "projects.list", allowed: true, data_scope: "team" },
      { permission_key: "projects.create", allowed: false, data_scope: "team" },
    ]);
  });
});
