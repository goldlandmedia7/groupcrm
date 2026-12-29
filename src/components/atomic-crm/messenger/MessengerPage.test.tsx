import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Conversation } from "../types";
import type * as ChatApiModule from "./chatApi";
import type * as LivekitServiceModule from "../meetings/livekitService";

const { markConversationRead } = vi.hoisted(() => ({
  markConversationRead: vi.fn(async () => undefined),
}));

vi.mock("./useChatNotifications", () => ({
  useChatNotifications: () => new Map<number, number>(),
}));
vi.mock("./chatApi", async (importOriginal) => ({
  ...(await importOriginal<typeof ChatApiModule>()),
  fetchConversationParticipants: async () => [],
  markConversationRead,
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

const conversation: Conversation = {
  id: 7,
  tenant_id: 1,
  type: "channel",
  name: "dubai-marina-villa-fit-out-site-coordination",
  description: "Daily coordination for the Marina villa site team",
  created_at: "2026-12-17T09:00:00Z",
  unread_count: 0,
};

const AUTH_USER_ID = "4d8f6a52-2b1e-4c4b-9a43-0e7f2b6c1d90";

describe("MessengerPage on a phone", () => {
  it("keeps the conversation header on one row with tappable, named actions", async () => {
    await page.viewport(375, 812);
    const screen = await render(
      <StoryWrapper
        // Phones keep the loaded user between tests, so all use the same one.
        authProvider={{
          getIdentity: async () => ({ id: AUTH_USER_ID, fullName: "QA User" }),
        }}
        data={{ conversations: [conversation], messages: [], projects: [] }}
      >
        <MessengerPage />
      </StoryWrapper>,
    );

    // Phones open on the chat list; tapping a chat opens it.
    await screen
      .getByRole("button", { name: conversation.name, exact: true })
      .click();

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

describe("MessengerPage read receipts", () => {
  beforeEach(() => {
    markConversationRead.mockClear();
  });

  it("marks only a conversation the user belongs to as read, never the default id", async () => {
    // Arrange: no ?c= in the URL, so the page starts on conversation 1, which
    // the user is not a member of (only conversation 7 is listed for them).
    await page.viewport(1280, 900);
    const screen = await render(
      <StoryWrapper
        authProvider={{
          getIdentity: async () => ({ id: AUTH_USER_ID, fullName: "QA User" }),
        }}
        data={{ conversations: [conversation], messages: [], projects: [] }}
      >
        <MessengerPage />
      </StoryWrapper>,
    );

    // Act: the page falls back to the user's own conversation.
    await expect
      .element(screen.getByRole("button", { name: "Members" }))
      .toBeVisible();

    // Assert
    await vi.waitFor(() =>
      expect(markConversationRead).toHaveBeenCalledWith(7, AUTH_USER_ID),
    );
    expect(markConversationRead).not.toHaveBeenCalledWith(1, AUTH_USER_ID);
  });

  it("reads nothing on a phone until the chat is opened", async () => {
    await page.viewport(375, 812);
    const screen = await render(
      <StoryWrapper
        authProvider={{
          getIdentity: async () => ({ id: AUTH_USER_ID, fullName: "QA User" }),
        }}
        data={{ conversations: [conversation], messages: [], projects: [] }}
      >
        <MessengerPage />
      </StoryWrapper>,
    );
    const chat = screen.getByRole("button", {
      name: conversation.name,
      exact: true,
    });
    await expect.element(chat).toBeVisible();
    expect(markConversationRead).not.toHaveBeenCalled();

    await chat.click();
    await expect
      .element(screen.getByRole("button", { name: "Back to conversations" }))
      .toBeVisible();
    await vi.waitFor(
      () => expect(markConversationRead).toHaveBeenCalledWith(7, AUTH_USER_ID),
      { timeout: 10_000 },
    );
  });

  it("marks nothing read when the user belongs to no conversation", async () => {
    // Arrange / Act
    await render(
      <StoryWrapper
        authProvider={{
          getIdentity: async () => ({ id: AUTH_USER_ID, fullName: "QA User" }),
        }}
        data={{ conversations: [], messages: [], projects: [] }}
      >
        <MessengerPage />
      </StoryWrapper>,
    );
    await expect
      .element(page.getByText(/channels/i).first())
      .toBeInTheDocument();

    // Assert
    expect(markConversationRead).not.toHaveBeenCalled();
  });
});
