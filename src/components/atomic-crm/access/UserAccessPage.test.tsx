import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const edge = vi.hoisted(() => ({ invoke: vi.fn() }));
const lifecycle = vi.hoisted(() => ({
  listAccessRequests: vi.fn(),
  subscribeToAccessRequests: vi.fn(() => () => undefined),
  expireMemberships: vi.fn(() => Promise.resolve(0)),
}));

vi.mock("./lifecycleApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...lifecycle,
}));

vi.mock("../providers/supabase/invokeEdgeFunction", () => ({
  invokeEdgeFunction: (_name: string, body: { action: string }) =>
    edge.invoke(body.action, body),
}));

import { UserAccessPage } from "./UserAccessPage";

const renderPage = (url = "/users-access") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <UserAccessPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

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
    lifecycle.listAccessRequests.mockReset();
    lifecycle.listAccessRequests.mockResolvedValue([]);
  });

  it("opens Requests from a notification link and shows how many are waiting", async () => {
    mockServer();
    lifecycle.listAccessRequests.mockResolvedValue([
      {
        id: 46,
        tenant_id: 1,
        requester_user_id: "00000000-0000-4000-8000-000000000002",
        permission_key: "projects.create",
        reason: "I now run the Marina site",
        requested_until: null,
        status: "pending",
        decided_by: null,
        decided_at: null,
        decision_note: null,
        granted_until: null,
        created_at: new Date().toISOString(),
      },
    ]);
    const screen = await renderPage("/users-access?tab=requests");

    await expect
      .element(screen.getByText("I now run the Marina site"))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Requests 1 waiting" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Approve" }))
      .toBeVisible();
  });

  it("shows no waiting count when the only pending request is the admin's own", async () => {
    mockServer();
    lifecycle.listAccessRequests.mockResolvedValue([
      {
        id: 47,
        tenant_id: 1,
        requester_user_id: "00000000-0000-4000-8000-000000000001",
        permission_key: "projects.create",
        reason: "Needed for the audit",
        requested_until: null,
        status: "pending",
        decided_by: null,
        decided_at: null,
        decision_note: null,
        granted_until: null,
        created_at: new Date().toISOString(),
      },
    ]);
    const screen = await renderPage("/users-access?tab=requests");

    await expect
      .element(screen.getByText("No requests are waiting."))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Requests", exact: true }))
      .toBeVisible();
  });

  it("asks before suspending someone and suspends only after the admin confirms", async () => {
    const setStatus = vi.fn(() => Promise.resolve({ ok: true }));
    mockServer({ set_user_status: setStatus });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Suspend" }).click();
    await expect
      .element(screen.getByText("Suspend Mariam Haddad-Al-Mansouri?"))
      .toBeVisible();
    await screen.getByRole("button", { name: "Keep active" }).click();
    expect(setStatus).not.toHaveBeenCalled();

    await screen.getByRole("button", { name: "Suspend" }).click();
    await screen.getByRole("button", { name: "Suspend account" }).click();
    await expect.poll(() => setStatus.mock.calls.length).toBe(1);
  });

  it("fits a 375px phone screen with tappable user actions", async () => {
    await page.viewport(375, 812);
    mockServer();
    const screen = await renderPage();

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
    const screen = await renderPage();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "Your session is invalid or has expired. Please sign in again.",
      );
  });

  it("edits role permissions in a dialog that Escape closes", async () => {
    await page.viewport(375, 812);
    mockServer();
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Roles & permissions" }).click();
    await screen.getByRole("button", { name: "Edit permissions" }).click();

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    await expect
      .element(
        dialog.getByRole("checkbox", { name: "Allow Projects · See list" }),
      )
      .toBeChecked();
    await expect
      .element(dialog.getByRole("checkbox", { name: "Allow Projects · Add" }))
      .not.toBeChecked();

    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
  });
  it("saves an Own + team record scope chosen for a module", async () => {
    mockServer({ save_role: () => Promise.resolve({ ok: true }) });
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Roles & permissions" }).click();
    await screen.getByRole("button", { name: "Edit permissions" }).click();
    const dialog = screen.getByRole("dialog");
    const scope = dialog.getByRole("combobox", {
      name: "Projects records visible",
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

  describe("role-based user management", () => {
    const ADMIN_ROLE = {
      id: 2,
      role_key: "company_admin",
      label: "Company Admin",
      description: "",
      tenant_id: null,
      is_system: true,
      permissions: [
        { permission_key: "users.manage", allowed: true, data_scope: "tenant" },
      ],
    };
    const SALES_ROLE = {
      id: 6,
      role_key: "sales",
      label: "Sales",
      description: "",
      tenant_id: null,
      is_system: true,
      permissions: [
        { permission_key: "contacts.list", allowed: true, data_scope: "own" },
        { permission_key: "contacts.create", allowed: true, data_scope: "own" },
      ],
    };
    const NEW_HIRE = {
      user_id: "00000000-0000-4000-8000-000000000003",
      first_name: "Omar",
      last_name: "Saeed",
      email: "omar@example.com",
      status: "active",
      administrator: false,
      last_sign_in_at: null,
      memberships: [
        {
          tenant_id: 1,
          is_default: true,
          access_role_id: 6,
          access_role: { label: "Sales", role_key: "sales" },
        },
      ],
    };
    const OTHER_ADMIN = {
      ...NEW_HIRE,
      user_id: "00000000-0000-4000-8000-000000000004",
      first_name: "Huda",
      last_name: "Admin",
      email: "huda@example.com",
      last_sign_in_at: "2026-12-01T08:00:00Z",
      memberships: [
        {
          tenant_id: 1,
          is_default: true,
          access_role_id: 2,
          access_role: { label: "Company Admin", role_key: "company_admin" },
        },
      ],
    };
    const companyAdminServer = (
      extra: Partial<Record<string, () => Promise<unknown>>> = {},
    ) =>
      mockServer({
        context: () =>
          Promise.resolve({
            actor_user_id: "00000000-0000-4000-8000-000000000001",
            tenants: [{ id: 1, name: "Goldland Contracting LLC" }],
            default_tenant_id: 1,
            can_manage_roles: true,
            is_super_admin: false,
          }),
        list_users: () => Promise.resolve({ data: [NEW_HIRE, OTHER_ADMIN] }),
        list_roles: () =>
          Promise.resolve({
            roles: [ADMIN_ROLE, SALES_ROLE],
            permissions: PERMISSIONS,
          }),
        ...extra,
      });

    it("lets a Company Admin add staff but not grant an admin role", async () => {
      companyAdminServer();
      const screen = await renderPage();

      await screen.getByRole("button", { name: "Add user" }).click();
      const dialog = screen.getByRole("dialog");
      const role = dialog.getByLabelText("Role *");

      await expect.element(role).toHaveValue("6");
      await expect
        .element(
          dialog.getByRole("option", {
            name: "Company Admin (Only a Super Admin can grant this role)",
          }),
        )
        .toBeDisabled();
      // The detailed permission list is folded away until asked for.
      await expect
        .element(dialog.getByText("view, add · Own records"))
        .not.toBeVisible();
      await dialog.getByText("See what they can do").click();
      await expect
        .element(dialog.getByText("view, add · Own records"))
        .toBeVisible();
      await expect.element(dialog.getByText(/Sales executive/)).toBeVisible();
    });

    it("does not let a Company Admin change another admin", async () => {
      companyAdminServer();
      const screen = await renderPage();

      await expect.element(screen.getByText("Huda Admin")).toBeVisible();
      const manageButtons = screen
        .getByRole("button", { name: "Manage access" })
        .all();
      await expect.element(manageButtons[0]).toBeEnabled();
      await expect.element(manageButtons[1]).toBeDisabled();
    });

    it("shows what a person can actually do, per company", async () => {
      companyAdminServer({
        effective_access: () =>
          Promise.resolve({
            data: [
              {
                tenant_id: 1,
                permission_key: "contacts.list",
                data_scope: "own",
                source: "role",
              },
              {
                tenant_id: 1,
                permission_key: "deals.list",
                data_scope: "own",
                source: "exception",
              },
            ],
            overrides: [
              {
                tenant_id: 1,
                permission_key: "deals.list",
                effect: "allow",
                data_scope: "own",
                reason: "Covering for a colleague",
                expires_at: null,
              },
            ],
          }),
      });
      const screen = await renderPage();

      await screen.getByRole("button", { name: "View access" }).first().click();
      const dialog = screen.getByRole("dialog", { name: "Access: Omar Saeed" });

      await expect
        .element(dialog.getByText("Goldland Contracting LLC · Sales"))
        .toBeVisible();
      await expect.element(dialog.getByText("Leads")).toBeVisible();
      await expect
        .element(dialog.getByText(/Covering for a colleague/))
        .toBeVisible();
    });

    it("gives a one-time setup link for someone who never signed in", async () => {
      companyAdminServer({
        setup_link: () =>
          Promise.resolve({ link: "https://example.invalid/verify?token=abc" }),
      });
      const screen = await renderPage();

      await expect.element(screen.getByText("Never signed in")).toBeVisible();
      await screen.getByRole("button", { name: "Setup link" }).click();
      const dialog = screen.getByRole("dialog");
      await expect
        .element(dialog.getByText(/send it only through a private chat/))
        .toBeVisible();
      await dialog.getByRole("button", { name: "Create link" }).click();

      await expect
        .element(dialog.getByLabelText("One-time link"))
        .toHaveValue("https://example.invalid/verify?token=abc");
    });
  });
});
