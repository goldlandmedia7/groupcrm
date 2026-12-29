import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { useNavigate } from "react-router";

import "@/index.css";
import { StoryWrapper } from "@/test/StoryWrapper";
import type { Conversation, Message } from "../types";
import type * as ChatApiModule from "./chatApi";
import type * as LivekitServiceModule from "../meetings/livekitService";
import type * as WorkApiModule from "../work/workApi";

const { toggleMessageReaction } = vi.hoisted(() => ({
  toggleMessageReaction: vi.fn(),
}));
const ME = "4d8f6a52-2b1e-4c4b-9a43-0e7f2b6c1d90";
const SARA = "9b1c2d3e-4f50-4a6b-8c7d-0e1f2a3b4c5d";

vi.mock("./useChatNotifications", () => ({
  useChatNotifications: () => new Map<number, number>(),
}));
vi.mock("./chatApi", async (importOriginal) => ({
  ...(await importOriginal<typeof ChatApiModule>()),
  fetchConversationParticipants: async () => [],
  markConversationRead: async () => undefined,
  toggleMessageReaction,
}));
vi.mock("../work/workApi", async (importOriginal) => ({
  ...(await importOriginal<typeof WorkApiModule>()),
  listPeopleNames: async () => [
    {
      user_id: SARA,
      first_name: "Sara",
      last_name: "Ali",
      department_name: null,
      manager_user_id: null,
    },
  ],
}));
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
  name: "site-team",
  created_at: "2026-12-17T09:00:00Z",
  unread_count: 0,
};
const message = (id: number, overrides: Partial<Message>): Message => ({
  id,
  conversation_id: 7,
  sender_id: SARA,
  sender_name: "Sara Ali",
  body: "",
  attachments: [],
  created_at: `2026-12-24T07:0${id}:00Z`,
  ...overrides,
});
const MESSAGES = [
  message(1, {
    body: "Concrete arrives at 7",
    reactions: [{ emoji: "like", count: 1, users: [SARA] }],
  }),
  message(2, {
    attachments: [
      { file_name: "plan.pdf", file_url: "#", file_type: "application/pdf" },
    ],
  }),
];

/** Stands in for the phone's own Back and Forward. */
const PhoneButtons = () => {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate(-1)}>Phone back</button>
      <button onClick={() => navigate(1)}>Phone forward</button>
    </>
  );
};

const openChat = async () => {
  await page.viewport(375, 812);
  const screen = await render(
    <StoryWrapper
      authProvider={{
        getIdentity: async () => ({ id: ME, fullName: "Test User" }),
      }}
      data={{
        conversations: [conversation],
        messages: MESSAGES,
        projects: [],
      }}
    >
      <PhoneButtons />
      <MessengerPage />
    </StoryWrapper>,
  );
  await screen.getByRole("button", { name: "site-team", exact: true }).click();
  await expect.element(screen.getByText("Concrete arrives at 7")).toBeVisible();
  return screen;
};

describe("Messenger on a phone", () => {
  beforeEach(() => {
    toggleMessageReaction.mockReset();
  });

  it("goes back to the chat list and forward into the chat again", async () => {
    const screen = await openChat();
    const chat = screen.getByRole("button", { name: "Back to conversations" });
    const list = screen.getByRole("searchbox", { name: "Search chats" });

    await screen.getByRole("button", { name: "Phone back" }).click();
    await expect.element(list).toBeVisible();
    await screen.getByRole("button", { name: "Phone forward" }).click();
    await expect.element(chat).toBeVisible();
    await chat.click();
    await expect.element(list).toBeVisible();
  });

  it("counts my like at once, before the server answers", async () => {
    toggleMessageReaction.mockReturnValue(new Promise(() => undefined));
    const screen = await openChat();
    await screen.getByRole("button", { name: "Like: 1" }).click();
    await expect
      .element(screen.getByRole("button", { name: "Like: 2" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(toggleMessageReaction).toHaveBeenCalledWith(1, "like");
  });

  it("takes the like back when it could not be saved", async () => {
    toggleMessageReaction.mockRejectedValue(new Error("You are offline"));
    const screen = await openChat();
    await screen.getByRole("button", { name: "Like: 1" }).click();
    await expect.element(screen.getByText("You are offline")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Like: 1" }))
      .toHaveAttribute("aria-pressed", "false");
  });

  it("shows who reacted", async () => {
    const screen = await openChat();
    await screen.getByRole("button", { name: "See who" }).click();
    await expect.element(screen.getByText("Like · 1")).toBeVisible();
    await expect
      .element(screen.getByRole("listitem"))
      .toHaveTextContent("Sara Ali");
  });

  it("lets a finger react to a file, inside the screen", async () => {
    toggleMessageReaction.mockResolvedValue([
      { emoji: "love", count: 1, users: [ME] },
    ]);
    const screen = await openChat();
    await screen.getByRole("button", { name: "Reply or react" }).click();
    const love = screen.getByRole("button", { name: "React with Love" }).last();
    const box = love.element().getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.right).toBeLessThanOrEqual(375);
    await love.click();
    await expect
      .element(screen.getByRole("button", { name: "Love: 1" }))
      .toBeVisible();
  });
});
