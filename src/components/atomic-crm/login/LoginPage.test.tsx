import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import { CONFIGURATION_STORE_KEY } from "../root/ConfigurationContext";
import { defaultConfiguration } from "../root/defaultConfiguration";
import { LoginPage } from "./LoginPage";

const renderLogin = (login: AuthProvider["login"]) => {
  const authProvider: AuthProvider = {
    login,
    logout: () => Promise.resolve(),
    checkAuth: () => Promise.reject(),
    checkError: () => Promise.resolve(),
    getPermissions: () => Promise.resolve(),
  };
  return render(
    <CoreAdminContext
      authProvider={authProvider}
      store={memoryStore({ [CONFIGURATION_STORE_KEY]: defaultConfiguration })}
    >
      <LoginPage />
    </CoreAdminContext>,
  );
};

describe("LoginPage", () => {
  it("shows the brand and the sign-in form", async () => {
    const screen = await renderLogin(() => Promise.resolve());
    await expect
      .element(
        screen.getByRole("heading", { name: "Sign in to your workspace" }),
      )
      .toBeVisible();
    await expect.element(screen.getByLabelText("Work Email")).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "Forgot password?" }))
      .toBeVisible();
  });

  it("signs in with the typed credentials and reports a refusal", async () => {
    const login = vi.fn(() => Promise.reject(new Error("Invalid login")));
    const screen = await renderLogin(login);

    await userEvent.fill(
      screen.getByLabelText("Work Email"),
      "staff@example.com",
    );
    await userEvent.fill(
      screen.getByLabelText("Password", { exact: true }),
      "correct horse",
    );
    await screen.getByRole("button", { name: "Sign In to Workspace" }).click();

    await expect.element(screen.getByText("Invalid login")).toBeVisible();
    expect(login).toHaveBeenCalledWith({
      email: "staff@example.com",
      password: "correct horse",
    });
  });

  it("lets the user reveal the password", async () => {
    const screen = await renderLogin(() => Promise.resolve());
    const password = screen.getByLabelText("Password", { exact: true });
    await expect.element(password).toHaveAttribute("type", "password");
    await screen.getByRole("button", { name: "Show password" }).click();
    await expect.element(password).toHaveAttribute("type", "text");
  });
});
