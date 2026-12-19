import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import type { CallablePerson, StartCallDetail } from "./callsApi";

const api = vi.hoisted(() => ({ listCallablePeople: vi.fn() }));
vi.mock("./callsApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));
vi.mock("../meetings/livekitService", () => ({
  isSupabaseBackendAvailable: () => true,
}));

import { CallButton } from "./CallButton";
import { START_CALL_EVENT } from "./callsApi";

const people: CallablePerson[] = [
  {
    user_id: "u-sara",
    first_name: "Sara",
    last_name: "Ali",
    email: "sara@example.com",
    role_label: "Sales",
    tenant_id: 1,
    tenant_name: "Goldland",
  },
  {
    user_id: "u-omar",
    first_name: "Omar",
    last_name: "Khan",
    email: "omar@example.com",
    role_label: "Designer",
    tenant_id: 3,
    tenant_name: "Casavera",
  },
];

const authProvider = (canCall: boolean): AuthProvider => ({
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  canAccess: async ({ resource, action }) =>
    canCall || !(resource === "calls" && action === "create"),
});

const renderButton = (canCall: boolean) =>
  render(
    <CoreAdminContext
      authProvider={authProvider(canCall)}
      store={memoryStore()}
    >
      <CallButton />
    </CoreAdminContext>,
  );

describe("CallButton", () => {
  beforeEach(() => {
    api.listCallablePeople.mockReset();
    api.listCallablePeople.mockResolvedValue(people);
  });

  it("is hidden from people without the Calls permission", async () => {
    renderButton(false);

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(
      page.getByRole("button", { name: "Call a colleague" }).query(),
    ).toBeNull();
  });

  it("lists the people you may call, filters them, and rings the chosen one", async () => {
    const requested: StartCallDetail[] = [];
    const listener = (event: Event) =>
      requested.push((event as CustomEvent<StartCallDetail>).detail);
    window.addEventListener(START_CALL_EVENT, listener);
    renderButton(true);

    await page.getByRole("button", { name: "Call a colleague" }).click();
    await expect.element(page.getByText("Sara Ali")).toBeVisible();
    await page.getByLabelText("Search people").fill("casavera");
    await expect.element(page.getByText("Sara Ali")).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Video call Omar Khan" }).click();

    expect(requested).toEqual([
      { calleeId: "u-omar", calleeName: "Omar Khan", mode: "video" },
    ]);
    window.removeEventListener(START_CALL_EVENT, listener);
  });
});
