import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { useState } from "react";

type ChangeHandler = () => void;

const realtime = vi.hoisted(() => {
  const state = {
    created: 0,
    removed: 0,
    handlers: new Map<string, ChangeHandler>(),
    subscribed: false,
  };
  interface FakeChannel {
    on: (
      type: string,
      filter: { table: string },
      handler: ChangeHandler,
    ) => FakeChannel;
    subscribe: () => FakeChannel;
  }
  const channel: FakeChannel = {
    on(
      _type: string,
      filter: { table: string },
      handler: ChangeHandler,
    ): FakeChannel {
      // Mirrors realtime-js: bindings cannot be added once subscribed.
      if (state.subscribed) {
        throw new Error(
          "cannot add postgres_changes callbacks after subscribe()",
        );
      }
      state.handlers.set(filter.table, handler);
      return channel;
    },
    subscribe(): FakeChannel {
      state.subscribed = true;
      return channel;
    },
  };
  const client = {
    channel: () => {
      state.created += 1;
      return channel;
    },
    removeChannel: async () => {
      state.removed += 1;
      state.subscribed = false;
      state.handlers.clear();
    },
  };
  return { state, client };
});

vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => ({
  getSupabaseClient: () => realtime.client,
}));
vi.mock("@/components/atomic-crm/meetings/livekitService", () => ({
  isSupabaseBackendAvailable: () => true,
}));

import { useRealtimeSync } from "./useRealtimeSync";

const SyncCounter = ({ label }: { label: string }) => {
  const [count, setCount] = useState(0);
  useRealtimeSync(() => setCount((c) => c + 1));
  return (
    <p>
      {label}: {count}
    </p>
  );
};

const Page = ({ showWidget }: { showWidget: boolean }) => (
  <>
    <SyncCounter label="dashboard" />
    {showWidget ? <SyncCounter label="widget" /> : null}
  </>
);

describe("useRealtimeSync", () => {
  beforeEach(() => {
    realtime.state.created = 0;
    realtime.state.removed = 0;
    realtime.state.subscribed = false;
    realtime.state.handlers.clear();
  });

  it("lets two components on one page share a subscription without crashing", async () => {
    const screen = await render(<Page showWidget />);

    realtime.state.handlers.get("projects")?.();

    await expect.element(screen.getByText("dashboard: 1")).toBeVisible();
    await expect.element(screen.getByText("widget: 1")).toBeVisible();
    expect(realtime.state.created).toBe(1);
  });

  it("refreshes open views when meetings and leads change", async () => {
    const screen = await render(<Page showWidget={false} />);

    realtime.state.handlers.get("meetings")?.();
    realtime.state.handlers.get("leads")?.();

    await expect.element(screen.getByText("dashboard: 2")).toBeVisible();
  });

  it("refreshes open views when a payment is recorded on another device", async () => {
    const screen = await render(<Page showWidget={false} />);

    realtime.state.handlers.get("invoice_payments")?.();
    realtime.state.handlers.get("invoices")?.();

    await expect.element(screen.getByText("dashboard: 2")).toBeVisible();
  });

  it("keeps the subscription while any view still uses it", async () => {
    const screen = await render(<Page showWidget />);

    await screen.rerender(<Page showWidget={false} />);
    realtime.state.handlers.get("deals")?.();

    await expect.element(screen.getByText("dashboard: 1")).toBeVisible();
    expect(realtime.state.removed).toBe(0);

    await screen.unmount();
    expect(realtime.state.removed).toBe(1);
  });

  it("does not refetch open views for access-control changes", async () => {
    const screen = await render(<Page showWidget={false} />);

    realtime.state.handlers.get("access_role_permissions")?.();
    realtime.state.handlers.get("deals")?.();

    await expect.element(screen.getByText("dashboard: 1")).toBeVisible();
  });
});
