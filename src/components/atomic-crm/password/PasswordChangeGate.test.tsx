import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";

const api = vi.hoisted(() => ({ chooseOwnPassword: vi.fn() }));
vi.mock("./passwordChangeApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  chooseOwnPassword: api.chooseOwnPassword,
}));

import { PasswordChangeGate } from "./PasswordChangeGate";

let mustChange = true;
const authProvider = {
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  getIdentity: async () => ({ id: "u-1", fullName: "Sara Ali" }),
  getMustChangePassword: async () => mustChange,
} as AuthProvider;

const renderGate = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
        <PasswordChangeGate>
          <p>CRM home</p>
        </PasswordChangeGate>
      </CoreAdminContext>
    </QueryClientProvider>,
  );

describe("PasswordChangeGate", () => {
  beforeEach(() => {
    mustChange = true;
    api.chooseOwnPassword.mockReset();
    api.chooseOwnPassword.mockImplementation(async () => {
      mustChange = false;
    });
  });

  it("asks someone with an admin-set password to choose their own, then opens the CRM", async () => {
    await renderGate();

    await expect
      .element(page.getByRole("heading", { name: "Choose your own password" }))
      .toBeVisible();
    await page.getByLabelText("New password").fill("MyOwnSecret42");
    await page.getByLabelText("Repeat new password").fill("MyOwnSecret42");
    await page.getByRole("button", { name: "Save password" }).click();

    await expect.element(page.getByText("CRM home")).toBeVisible();
    expect(api.chooseOwnPassword).toHaveBeenCalledWith("MyOwnSecret42");
  });

  it("refuses passwords that do not match or are too weak", async () => {
    await renderGate();

    await page.getByLabelText("New password").fill("MyOwnSecret42");
    await page.getByLabelText("Repeat new password").fill("MyOwnSecret43");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect
      .element(page.getByText("The two passwords do not match"))
      .toBeVisible();

    await page.getByLabelText("New password").fill("short");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect
      .element(page.getByText("Use at least 10 characters"))
      .toBeVisible();
    expect(api.chooseOwnPassword).not.toHaveBeenCalled();
  });

  it("shows the CRM straight away for everyone else", async () => {
    mustChange = false;
    await renderGate();

    await expect.element(page.getByText("CRM home")).toBeVisible();
  });
});
