import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Conversation } from "../types";
import type * as ChatApiModule from "./chatApi";

vi.mock("./useChatNotifications", () => ({
  useChatNotifications: () => new Map<number, number>(),
}));
vi.mock("./chatApi", async (importOriginal) => ({
  ...(await importOriginal<typeof ChatApiModule>()),
  fetchConversationParticipants: async () => [],
  markConversationRead: async () => undefined,
}));

import { MessengerPage } from "./MessengerPage";

const conversation: Conversation = {
  id: 7,
  tenant_id: 1,
  type: "channel",
  name: "dubai-marina-villa-fit-out-site-coordination",
  description: "Daily coordination for the Marina villa site team",
  created_at: "2026-12-17T09:00:00Z",
  unread_count: 0,
};

describe("MessengerPage on a phone", () => {
  it("keeps the conversation header on one row with tappable, named actions", async () => {
    await page.viewport(375, 812);
    const screen = await render(
      <StoryWrapper
        data={{ conversations: [conversation], messages: [], projects: [] }}
      >
        <MessengerPage />
      </StoryWrapper>,
    );

    // The first conversation opens automatically.

    const actions = [
      screen.getByRole("button", { name: "Members" }),
      screen.getByRole("button", { name: "Start voice call" }),
      screen.getByRole("button", { name: "Start video call" }),
    ];
    for (const action of actions) {
      await expect.element(action).toBeVisible();
      const box = action.element().getBoundingClientRect();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.right).toBeLessThanOrEqual(375);
    }
    // All actions share the title's row instead of wrapping below it.
    const tops = actions.map(
      (action) => action.element().getBoundingClientRect().top,
    );
    expect(new Set(tops).size).toBe(1);
    await expect
      .element(screen.getByRole("button", { name: "Back to conversations" }))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(375);
  });
});
