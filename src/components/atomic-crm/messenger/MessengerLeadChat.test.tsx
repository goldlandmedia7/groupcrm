import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Conversation } from "../types";
import type * as ChatApiModule from "./chatApi";
import type * as LivekitServiceModule from "../meetings/livekitService";

vi.mock("./useChatNotifications", () => ({
  useChatNotifications: () => new Map<number, number>(),
}));
vi.mock("./chatApi", async (importOriginal) => ({
  ...(await importOriginal<typeof ChatApiModule>()),
  fetchConversationParticipants: async () => [],
  markConversationRead: async () => undefined,
}));
// Live updates need a real Supabase server; these tests are about the page.
vi.mock("@/hooks/useRealtimeMessaging", () => ({
  useRealtimeMessaging: () => undefined,
}));
vi.mock("../meetings/livekitService", async (importOriginal) => ({
  ...(await importOriginal<typeof LivekitServiceModule>()),
  isSupabaseBackendAvailable: () => true,
}));

import { MessengerPage } from "./MessengerPage";

const leadChat: Conversation = {
  id: 22,
  tenant_id: 1,
  type: "lead",
  name: "Lead: Muhammad",
  description: "Discussion for this lead",
  discussion_deal_id: 101,
  created_at: "2026-12-22T09:00:00Z",
  unread_count: 0,
};

describe("MessengerPage lead discussions", () => {
  it("lists the lead's chat and links back to the lead, like View deal", async () => {
    const screen = await render(
      <StoryWrapper
        initialEntries={["/?c=22"]}
        data={{ conversations: [leadChat], messages: [], projects: [] }}
      >
        <MessengerPage />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Lead discussions")).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "View lead" }))
      .toHaveAttribute("href", "/deals/101/show");
    await expect
      .element(
        screen.getByText("This chat was created to discuss lead Muhammad"),
      )
      .toBeVisible();
  });
});
