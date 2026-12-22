import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";

const unread = vi.hoisted(() => ({ fetch: vi.fn() }));
const live = vi.hoisted(() => ({
  onChange: undefined as undefined | (() => void),
}));

vi.mock("../meetings/livekitService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isSupabaseBackendAvailable: () => true,
}));
vi.mock("../messenger/unreadMessages", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchUnreadMessageRows: unread.fetch,
}));
vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => {
  const channel = {
    on: (_type: string, _filter: unknown, handler: () => void) => {
      live.onChange = handler;
      return channel;
    },
    subscribe: () => channel,
  };
  return {
    getSupabaseClient: () => ({
      channel: () => channel,
      removeChannel: async () => undefined,
    }),
  };
});

import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { MobileNavigation } from "./MobileNavigation";

const ME = "00000000-0000-4000-8000-000000000007";
const message = (conversationId: number) => ({
  conversation_id: conversationId,
  notification_type: "message",
});

const renderNav = () =>
  render(
    <StoryWrapper
      initialEntries={["/"]}
      authProvider={{
        getIdentity: async () => ({ id: ME, user_id: ME, fullName: "Aisha" }),
      }}
    >
      <MobileNavigation />
    </StoryWrapper>,
  );

describe("unread messages badge", () => {
  beforeEach(async () => {
    await page.viewport(375, 812);
    unread.fetch.mockReset();
  });

  it("shows unread chat messages on the Messages tab from any page", async () => {
    unread.fetch.mockResolvedValue([message(14), message(14), message(15)]);
    renderNav();

    await expect
      .element(page.getByRole("link", { name: /^3 unread messages/ }))
      .toBeVisible();
  });

  it("updates live and disappears once the messages are read", async () => {
    unread.fetch.mockResolvedValue([message(14)]);
    renderNav();
    await expect
      .element(page.getByRole("link", { name: /^1 unread message\b/ }))
      .toBeVisible();

    unread.fetch.mockResolvedValue([]);
    live.onChange?.();

    await expect
      .element(page.getByRole("link", { name: "Messages", exact: true }))
      .toBeVisible();
  });

  it("shows unread chat messages on the desktop sidebar's Messages link", async () => {
    await page.viewport(1280, 800);
    unread.fetch.mockResolvedValue([message(14), message(15)]);
    render(
      <StoryWrapper
        initialEntries={["/"]}
        authProvider={{
          getIdentity: async () => ({ id: ME, user_id: ME, fullName: "Aisha" }),
        }}
      >
        <SidebarProvider defaultOpen>
          <AppSidebar />
        </SidebarProvider>
      </StoryWrapper>,
    );

    await expect
      .element(page.getByRole("link", { name: /Messages\s*2 unread messages/ }))
      .toBeVisible();
  });
});
