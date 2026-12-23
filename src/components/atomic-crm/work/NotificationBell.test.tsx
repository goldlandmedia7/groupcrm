import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { MemoryRouter, useLocation } from "react-router";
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
const push = vi.hoisted(() => ({
  getPushState: vi.fn(),
  enablePush: vi.fn(),
  disablePush: vi.fn(),
  refreshPushSubscription: vi.fn(),
}));
vi.mock("./pushSubscription", () => push);
vi.mock("../meetings/livekitService", () => ({
  isSupabaseBackendAvailable: () => true,
}));
// Captures the live subscription so a test can play a change or a reconnect.
const live = vi.hoisted(() => ({
  onChange: undefined as undefined | ((change: unknown) => void),
  onStatus: undefined as undefined | ((status: string) => void),
}));
vi.mock("../providers/supabase/supabase", () => {
  const channel = {
    on: (_type: string, _filter: unknown, handler: (c: unknown) => void) => {
      live.onChange = handler;
      return channel;
    },
    subscribe: (callback?: (status: string) => void) => {
      live.onStatus = callback;
      return channel;
    },
  };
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
    Object.values(push).forEach((mock) => mock.mockReset());
    push.getPushState.mockResolvedValue("off");
    push.refreshPushSubscription.mockResolvedValue(undefined);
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

  it("opens the lead when a new-lead alert is clicked", async () => {
    api.listWorkNotifications.mockResolvedValue([
      {
        id: 3,
        user_id: ME,
        notification_type: "lead_assigned",
        title: "New lead assigned to you",
        body: "Villa fit-out",
        payload: { lead_id: 41 },
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ]);
    const CurrentPath = () => <p>Path: {useLocation().pathname}</p>;
    const screen = await render(
      <MemoryRouter>
        <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
          <NotificationBell />
          <CurrentPath />
        </CoreAdminContext>
      </MemoryRouter>,
    );

    await screen
      .getByRole("button", { name: "Notifications, 1 unread" })
      .click();
    await screen.getByText("New lead assigned to you").click();

    await expect
      .element(screen.getByText("Path: /leads/41/show"))
      .toBeVisible();
  });

  it.each([
    [
      "meeting_reminder",
      "Starting soon: Site review",
      { meeting_id: 12 },
      "/meetings/12/show",
    ],
    [
      "access_request",
      "Sara requested access",
      { request_id: 46 },
      "/users-access?tab=requests",
    ],
    ["lead_assigned", "Lead assigned to you", { deal_id: 9 }, "/deals/9/show"],
    [
      "reminder_overdue_invoices",
      "2 overdue invoices",
      { path: "/invoices" },
      "/invoices",
    ],
    [
      "reminder_overdue_tasks",
      "1 overdue task",
      { path: "//elsewhere.example/phish" },
      "/my-day",
    ],
  ])(
    "opens the right screen for a %s alert",
    async (type, title, payload, path) => {
      api.listWorkNotifications.mockResolvedValue([
        {
          id: 4,
          user_id: ME,
          notification_type: type,
          title,
          body: null,
          payload,
          read_at: null,
          created_at: new Date().toISOString(),
        },
      ]);
      const CurrentPath = () => {
        const location = useLocation();
        return (
          <p>
            Path: {location.pathname}
            {location.search}
          </p>
        );
      };
      const screen = await render(
        <MemoryRouter>
          <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
            <NotificationBell />
            <CurrentPath />
          </CoreAdminContext>
        </MemoryRouter>,
      );

      await screen
        .getByRole("button", { name: "Notifications, 1 unread" })
        .click();
      await screen.getByText(title).click();

      await expect.element(screen.getByText(`Path: ${path}`)).toBeVisible();
    },
  );

  it("sends staff told of a decision to their own requests, not the admin page", async () => {
    api.listWorkNotifications.mockResolvedValue([
      {
        id: 5,
        user_id: ME,
        notification_type: "access_request",
        title: "Your access request was approved",
        body: "projects.create",
        payload: { request_id: 46 },
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ]);
    const staffAuth: AuthProvider = {
      ...authProvider,
      canAccess: async ({ resource }) => resource !== "users",
    };
    const CurrentPath = () => <p>Path: {useLocation().pathname}</p>;
    const screen = await render(
      <MemoryRouter>
        <CoreAdminContext authProvider={staffAuth} store={memoryStore()}>
          <NotificationBell />
          <CurrentPath />
        </CoreAdminContext>
      </MemoryRouter>,
    );

    await screen
      .getByRole("button", { name: "Notifications, 1 unread" })
      .click();
    await screen.getByText("Your access request was approved").click();

    await expect
      .element(screen.getByText("Path: /request-access"))
      .toBeVisible();
  });

  it("clears an alert that was marked read on another device", async () => {
    const screen = await render(
      <MemoryRouter>
        <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
          <NotificationBell />
        </CoreAdminContext>
      </MemoryRouter>,
    );
    await expect
      .element(screen.getByRole("button", { name: "Notifications, 1 unread" }))
      .toBeVisible();

    api.listWorkNotifications.mockResolvedValue([
      {
        id: 1,
        user_id: ME,
        notification_type: "task_assigned",
        title: "New task: Upload site photos",
        body: "Assigned by Omar Khalid",
        payload: { task_id: 2 },
        read_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
    ]);
    live.onChange?.({
      eventType: "UPDATE",
      new: { notification_type: "task_assigned" },
    });

    await expect
      .element(screen.getByRole("button", { name: "Notifications" }))
      .toBeVisible();
  });

  it("catches up on alerts sent while the connection was down", async () => {
    api.listWorkNotifications.mockResolvedValue([]);
    const screen = await render(
      <MemoryRouter>
        <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
          <NotificationBell />
        </CoreAdminContext>
      </MemoryRouter>,
    );
    await expect
      .element(screen.getByRole("button", { name: "Notifications" }))
      .toBeVisible();

    api.listWorkNotifications.mockResolvedValue([
      {
        id: 3,
        user_id: ME,
        notification_type: "lead_won",
        title: "Lead won",
        body: "Villa 12 MEP upgrade",
        payload: { deal_id: 9 },
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ]);
    live.onStatus?.("SUBSCRIBED");

    await expect
      .element(screen.getByRole("button", { name: "Notifications, 1 unread" }))
      .toBeVisible();
  });
  const openBell = async () => {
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
    return screen;
  };

  it("turns on alerts for when Connect is closed, and explains a refusal", async () => {
    push.enablePush.mockRejectedValueOnce(
      new Error("Notifications were not allowed."),
    );
    push.enablePush.mockResolvedValueOnce(undefined);
    const screen = await openBell();

    const turnOn = screen.getByRole("menuitem", {
      name: "Get alerts when Connect is closed",
    });
    await turnOn.click();
    await expect
      .element(screen.getByText("Notifications were not allowed."))
      .toBeVisible();

    push.getPushState.mockResolvedValue("on");
    await turnOn.click();
    await expect
      .element(
        screen.getByRole("menuitem", {
          name: "Turn off alerts on this device",
        }),
      )
      .toBeVisible();
    expect(push.enablePush).toHaveBeenCalledTimes(2);
    expect(push.refreshPushSubscription).toHaveBeenCalled();
  });

  it("tells iPhone users to add Connect to the Home Screen first", async () => {
    push.getPushState.mockResolvedValue("needs-install");
    const screen = await openBell();

    await expect.element(screen.getByText(/Add to Home Screen/)).toBeVisible();
    expect(screen.getByRole("menuitem", { name: /alerts/ }).query()).toBeNull();
  });
});
