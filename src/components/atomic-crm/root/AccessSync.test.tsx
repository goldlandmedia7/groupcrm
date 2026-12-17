import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CanAccess, CoreAdminContext, type AuthProvider } from "ra-core";

type ChangeHandler = () => void;

const realtime = vi.hoisted(() => {
  const handlers = new Map<string, ChangeHandler>();
  interface FakeChannel {
    on: (
      type: string,
      filter: { table: string },
      handler: ChangeHandler,
    ) => FakeChannel;
    subscribe: () => FakeChannel;
  }
  const channel: FakeChannel = {
    on(_type, filter, handler) {
      handlers.set(filter.table, handler);
      return channel;
    },
    subscribe: () => channel,
  };
  return {
    handlers,
    client: {
      channel: () => channel,
      removeChannel: async () => handlers.clear(),
    },
  };
});

vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => ({
  getSupabaseClient: () => realtime.client,
}));
vi.mock("@/components/atomic-crm/meetings/livekitService", () => ({
  isSupabaseBackendAvailable: () => true,
}));

import { AccessSync } from "./AccessSync";

describe("AccessSync", () => {
  it("hides a menu entry as soon as the user's role loses the permission", async () => {
    const granted = new Set(["projects.list"]);
    const authProvider: AuthProvider = {
      login: async () => undefined,
      logout: async () => undefined,
      checkAuth: async () => undefined,
      checkError: async () => undefined,
      getPermissions: async () => undefined,
      canAccess: async ({ resource, action }) =>
        granted.has(`${resource}.${action}`),
    };

    const screen = await render(
      <CoreAdminContext authProvider={authProvider}>
        <AccessSync />
        <CanAccess resource="projects" action="list">
          <a href="#/projects">Projects</a>
        </CanAccess>
      </CoreAdminContext>,
    );
    await expect.element(screen.getByText("Projects")).toBeVisible();

    // An administrator removes projects.list from the user's role.
    granted.delete("projects.list");
    realtime.handlers.get("access_role_permissions")?.();

    await expect.element(screen.getByText("Projects")).not.toBeInTheDocument();
  });
});
