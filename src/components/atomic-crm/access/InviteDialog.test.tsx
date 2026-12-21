import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import type { AccessRole } from "./accessApi";

const api = vi.hoisted(() => ({ invokeAccess: vi.fn() }));
vi.mock("./accessApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invokeAccess: api.invokeAccess,
}));

import { InviteDialog } from "./InviteDialog";
import { tenants } from "./accessApi";
import { initialPasswordSchema } from "./accessSchemas";
import { generatePassword } from "./generatePassword";

const salesRole: AccessRole = {
  id: 7,
  role_key: "sales",
  label: "Sales",
  description: "",
  tenant_id: null,
  is_system: true,
  permissions: [
    { permission_key: "leads.list", allowed: true, data_scope: "own" },
  ],
};

const renderDialog = async () => {
  const onSaved = vi.fn();
  await render(
    <InviteDialog
      roles={[salesRole]}
      tenants={tenants}
      defaultTenantId={1}
      isSuperAdmin={false}
      onClose={() => undefined}
      onSaved={onSaved}
    />,
  );
  await page.getByLabelText("First name *").fill("Sara");
  await page.getByLabelText("Last name *").fill("Ali");
  await page
    .getByLabelText("Work email *", { exact: true })
    .fill("Sara.Ali@Example.com");
  return onSaved;
};

describe("InviteDialog", () => {
  beforeEach(() => {
    api.invokeAccess.mockReset();
    api.invokeAccess.mockResolvedValue({ email_sent: false });
  });

  it("creates a user who can sign in with the password the admin sets, without email", async () => {
    const onSaved = await renderDialog();

    await page.getByLabelText("Password *").fill("Welcome2026x");
    await page.getByRole("button", { name: "Create user" }).click();

    await expect.poll(() => api.invokeAccess.mock.calls.length).toBe(1);
    const [action, payload] = api.invokeAccess.mock.calls[0];
    expect(action).toBe("invite_user");
    expect(payload).toMatchObject({
      email: "sara.ali@example.com",
      password: "Welcome2026x",
      send_setup_email: false,
      access_role_id: 7,
      default_tenant_id: 1,
    });
    expect(onSaved.mock.calls[0][0]).toMatch(/Share the password privately/);
  });

  it("can also email a setup link as a backup", async () => {
    api.invokeAccess.mockResolvedValue({ email_sent: true });
    await renderDialog();

    await page.getByLabelText("Password *").fill("Welcome2026x");
    await page
      .getByRole("checkbox", {
        name: "Also email them a link to set their own password",
      })
      .click();
    await page.getByRole("button", { name: "Create user" }).click();

    await expect.poll(() => api.invokeAccess.mock.calls.length).toBe(1);
    expect(api.invokeAccess.mock.calls[0][1]).toMatchObject({
      password: "Welcome2026x",
      send_setup_email: true,
    });
  });

  it("still supports inviting by email only, with no password", async () => {
    await renderDialog();

    await page.getByRole("radio", { name: "Email them a setup link" }).click();
    await page.getByRole("button", { name: "Send invitation" }).click();

    await expect.poll(() => api.invokeAccess.mock.calls.length).toBe(1);
    const payload = api.invokeAccess.mock.calls[0][1];
    expect(payload.send_setup_email).toBe(true);
    expect(payload.password).toBeUndefined();
  });

  it("refuses a weak password before calling the server", async () => {
    await renderDialog();

    await page.getByLabelText("Password *").fill("short");
    await page.getByRole("button", { name: "Create user" }).click();

    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(api.invokeAccess).not.toHaveBeenCalled();
  });

  it("generates passwords that meet the rule", () => {
    const passwords = Array.from({ length: 50 }, generatePassword);
    for (const password of passwords) {
      expect(initialPasswordSchema.safeParse(password).success).toBe(true);
    }
    expect(new Set(passwords).size).toBe(50);
  });
});
