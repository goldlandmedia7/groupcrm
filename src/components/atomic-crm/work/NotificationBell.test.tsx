import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { MemoryRouter } from "react-router";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import { ME } from "./workFixtures";

const api = vi.hoisted(() => ({
  listWorkNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
}));

vi.mock("./workApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));
vi.mock("../meetings/livekitService", () => ({
  isSupabaseBackendAvailable: () => true,
}));
vi.mock("../providers/supabase/supabase", () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    getSupabaseClient: () => ({
      channel: () => channel,
      removeChannel: async () => undefined,
    }),
  };
});

import { NotificationBell } from "./NotificationBell";

const authProvider: AuthProvider = {
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  getIdentity: async () => ({ id: 7, user_id: ME, fullName: "Aisha Rahman" }),
};

describe("NotificationBell", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.markNotificationsRead.mockResolvedValue(undefined);
    api.listWorkNotifications.mockResolvedValue([
      {
        id: 1,
        user_id: ME,
        notification_type: "task_assigned",
        title: "New task: Upload site photos",
        body: "Assigned by Omar Khalid",
        payload: { task_id: 2 },
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ]);
  });

  it("opens the alert list without crashing and lets the person mark all read", async () => {
    const screen = await render(
      <MemoryRouter>
        <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
          <NotificationBell />
        </CoreAdminContext>
      </MemoryRouter>,
    );

    await screen
      .getByRole("button", { name: "Notifications, 1 unread" })
      .click();

    await expect
      .element(screen.getByRole("heading", { name: "Notifications" }))
      .toBeVisible();
    await expect
      .element(screen.getByText("New task: Upload site photos"))
      .toBeVisible();
    await screen.getByRole("button", { name: "Mark all read" }).click();
    await expect
      .poll(() => api.markNotificationsRead.mock.calls[0])
      .toEqual([[1]]);
  });
});
