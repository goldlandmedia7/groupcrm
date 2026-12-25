import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Conversation, Message } from "../types";
import type * as ChatApiModule from "./chatApi";
import type * as LivekitServiceModule from "../meetings/livekitService";

vi.mock("./useChatNotifications", () => ({
  useChatNotifications: () => new Map<number, number>([[8, 3]]),
}));
vi.mock("./chatApi", async (importOriginal) => ({
  ...(await importOriginal<typeof ChatApiModule>()),
  fetchConversationParticipants: async () => [],
  markConversationRead: async () => undefined,
}));
vi.mock("@/hooks/useRealtimeMessaging", () => ({
  useRealtimeMessaging: () => undefined,
}));
vi.mock("../meetings/livekitService", async (importOriginal) => ({
  ...(await importOriginal<typeof LivekitServiceModule>()),
  isSupabaseBackendAvailable: () => false,
}));

import { MessengerPage } from "./MessengerPage";

const ME = "4d8f6a52-2b1e-4c4b-9a43-0e7f2b6c1d90";
const OTHER = "9b1c2d3e-4f50-4a6b-8c7d-0e1f2a3b4c5d";

const channel = (id: number, name: string): Conversation => ({
  id,
  tenant_id: 1,
  type: "channel",
  name,
  created_at: "2026-12-17T09:00:00Z",
  last_message_at: "2026-12-24T09:00:00Z",
  unread_count: 0,
});

const message = (
  id: number,
  senderId: string,
  senderName: string,
  body: string,
  createdAt: string,
): Message => ({
  id,
  conversation_id: 7,
  sender_id: senderId,
  sender_name: senderName,
  body,
  attachments: [],
  created_at: createdAt,
});

const renderPage = (messages: Message[] = []) =>
  render(
    <StoryWrapper
      authProvider={{
        getIdentity: async () => ({ id: ME, fullName: "Test User" }),
      }}
      data={{
        conversations: [channel(7, "site-team"), channel(8, "design-office")],
        messages,
        projects: [],
      }}
    >
      <MessengerPage />
    </StoryWrapper>,
  );

describe("Messenger conversation", () => {
  it("shows one header per run of messages and labels my own as You", async () => {
    await page.viewport(1280, 900);
    const screen = await renderPage([
      message(
        1,
        OTHER,
        "Sara Site",
        "Concrete arrives at 7",
        "2026-12-24T07:00:00Z",
      ),
      message(2, OTHER, "Sara Site", "Gate B please", "2026-12-24T07:01:00Z"),
      message(3, ME, "Test User", "On my way", "2026-12-24T07:02:00Z"),
    ]);

    await expect.element(screen.getByText("Gate B please")).toBeVisible();
    expect(screen.getByText("Sara Site", { exact: true }).all()).toHaveLength(
      1,
    );
    await expect
      .element(screen.getByText("You", { exact: true }))
      .toBeVisible();
  });

  it("opens web addresses in a new tab without giving the page access back", async () => {
    await page.viewport(1280, 900);
    const screen = await renderPage([
      message(
        1,
        OTHER,
        "Sara Site",
        "Drawings: https://example.com/plan.pdf",
        "2026-12-24T07:00:00Z",
      ),
    ]);

    const link = screen.getByRole("link", {
      name: "https://example.com/plan.pdf",
    });
    await expect.element(link).toHaveAttribute("target", "_blank");
    await expect.element(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("keeps an unsent message when switching to another chat and back", async () => {
    await page.viewport(1280, 900);
    const screen = await renderPage();
    const box = screen.getByRole("textbox", { name: "Message" });

    await box.fill("Half-written update");
    await screen.getByRole("button", { name: /design-office/ }).click();
    await expect.element(box).toHaveValue("");
    await screen
      .getByRole("button", { name: "site-team", exact: true })
      .click();

    await expect.element(box).toHaveValue("Half-written update");
  });

  it("shows unread chats and says when a search finds nothing", async () => {
    await page.viewport(1280, 900);
    const screen = await renderPage();

    await expect
      .element(screen.getByRole("button", { name: "design-office, 3 unread" }))
      .toBeVisible();

    await screen.getByRole("searchbox", { name: "Search chats" }).fill("zzz");
    await expect
      .element(screen.getByText("No chats match “zzz”."))
      .toBeVisible();
    await screen.getByRole("button", { name: "Clear search" }).click();
    await expect
      .element(screen.getByRole("button", { name: "site-team", exact: true }))
      .toBeVisible();
  });
});
