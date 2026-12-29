import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import "@/index.css";
import { StoryWrapper } from "@/test/StoryWrapper";
import type { Conversation, Message } from "../types";
import type * as ChatApiModule from "./chatApi";
import type * as LivekitServiceModule from "../meetings/livekitService";
import type * as SupabaseModule from "../providers/supabase/supabase";

const mocks = vi.hoisted(() => ({
  editMessage: vi.fn(),
  deleteMessage: vi.fn(),
  createSignedUrl: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));
const ME = "4d8f6a52-2b1e-4c4b-9a43-0e7f2b6c1d90";
const SARA = "9b1c2d3e-4f50-4a6b-8c7d-0e1f2a3b4c5d";
const PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

vi.mock("./useChatNotifications", () => ({
  useChatNotifications: () => new Map<number, number>(),
}));
vi.mock("./chatApi", async (importOriginal) => ({
  ...(await importOriginal<typeof ChatApiModule>()),
  fetchConversationParticipants: async () => [],
  markConversationRead: async () => undefined,
  editMessage: mocks.editMessage,
  deleteMessage: mocks.deleteMessage,
}));
vi.mock("../providers/supabase/supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof SupabaseModule>()),
  getSupabaseClient: () => ({
    rpc: mocks.rpc,
    storage: { from: mocks.from },
  }),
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
const FROM_SARA = message(1, { body: "Concrete arrives at 7" });
const FROM_ME = message(2, {
  sender_id: ME,
  sender_name: "Test User",
  body: "On my way",
});
const PHOTO = message(3, {
  attachments: [
    {
      file_name: "slab.jpg",
      file_url: "",
      file_type: "image/jpeg",
      file_path: "1/slab.jpg",
    },
  ],
});

const openChat = async (messages: Message[]) => {
  await page.viewport(375, 812);
  const screen = await render(
    <StoryWrapper
      authProvider={{
        getIdentity: async () => ({ id: ME, fullName: "Test User" }),
      }}
      data={{ conversations: [conversation], messages, projects: [] }}
    >
      <MessengerPage />
    </StoryWrapper>,
  );
  await screen.getByRole("button", { name: "site-team", exact: true }).click();
  await expect.element(screen.getByRole("log")).toBeVisible();
  return screen;
};

describe("Message actions on a phone", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.editMessage.mockResolvedValue(undefined);
    mocks.deleteMessage.mockResolvedValue(undefined);
    mocks.createSignedUrl.mockResolvedValue({ data: { signedUrl: PIXEL } });
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.from.mockReturnValue(mocks);
    mocks.rpc.mockResolvedValue({ data: { id: 50 }, error: null });
  });

  it("sends a reply that quotes the message it answers", async () => {
    const screen = await openChat([FROM_SARA]);
    await screen.getByText("Concrete arrives at 7").click();
    await screen.getByRole("button", { name: "Reply" }).click();
    await expect
      .element(screen.getByText("Replying to Sara Ali"))
      .toBeVisible();
    await screen.getByRole("textbox", { name: "Message" }).fill("Gate B");
    await screen.getByRole("button", { name: "Send message" }).click();
    await expect
      .poll(() => mocks.rpc.mock.calls[0])
      .toMatchObject(["crm_send_message", { _body: "Gate B", _reply_to: 1 }]);
    await expect
      .element(screen.getByText("Replying to Sara Ali"))
      .not.toBeInTheDocument();
  });

  it("opens a long chat at its latest message", async () => {
    const screen = await openChat(
      Array.from({ length: 30 }, (_, index) =>
        message(index + 1, {
          body: `Update ${index + 1}`,
          created_at: new Date(Date.UTC(2026, 11, 24, 7, index)).toISOString(),
        }),
      ),
    );
    await expect
      .element(screen.getByText("Update 30", { exact: true }))
      .toBeInViewport();
  });

  it("shows the quoted message above a reply", async () => {
    const screen = await openChat([
      FROM_SARA,
      { ...FROM_ME, reply_to: 1, edited_at: "2026-12-24T07:05:00Z" },
    ]);
    await expect
      .poll(() => screen.getByText("Concrete arrives at 7").all().length)
      .toBe(2);
    await expect.element(screen.getByText("Edited")).toBeVisible();
  });

  it("edits only my own message, with the whole bar on screen", async () => {
    const screen = await openChat([FROM_SARA, FROM_ME]);
    // One "more" button: Sara's message offers none.
    const more = screen.getByRole("button", { name: "More message actions" });
    await screen.getByText("On my way").click();
    const bar = more.element().parentElement!.getBoundingClientRect();
    expect(bar.left).toBeGreaterThanOrEqual(0);
    expect(bar.right).toBeLessThanOrEqual(375);
    await more.click();
    await screen.getByRole("menuitem", { name: "Edit" }).click();
    await screen.getByRole("textbox", { name: "Message text" }).fill("At 8");
    await screen.getByRole("button", { name: "Save" }).click();
    await expect
      .poll(() => mocks.editMessage.mock.calls[0])
      .toEqual([2, "At 8"]);
  });

  it("deletes only after I confirm, and says why it failed", async () => {
    mocks.deleteMessage.mockRejectedValue(new Error("You are offline"));
    const screen = await openChat([FROM_ME]);
    await screen.getByText("On my way").click();
    await screen.getByRole("button", { name: "More message actions" }).click();
    await screen.getByRole("menuitem", { name: "Delete" }).click();
    expect(mocks.deleteMessage).not.toHaveBeenCalled();
    await screen.getByRole("button", { name: "Delete message" }).click();
    await expect.element(screen.getByText("You are offline")).toBeVisible();
    expect(mocks.deleteMessage).toHaveBeenCalledWith(2);
  });

  it("shows a deleted message as a placeholder without actions", async () => {
    const screen = await openChat([
      { ...FROM_ME, body: "", deleted_at: "2026-12-24T08:00:00Z" },
    ]);
    await expect
      .element(screen.getByText("This message was deleted"))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Reply" }))
      .not.toBeInTheDocument();
  });

  it("shows a photo as a picture that opens larger", async () => {
    const screen = await openChat([PHOTO]);
    await screen.getByRole("button", { name: "View photo slab.jpg" }).click();
    await expect
      .element(
        screen.getByRole("dialog").getByRole("img", { name: "slab.jpg" }),
      )
      .toBeInTheDocument();
    // Sent before chat files were private, so it is still in the old bucket.
    expect(mocks.from).toHaveBeenCalledWith("attachments");
    expect(mocks.createSignedUrl).toHaveBeenCalledWith("1/slab.jpg", 3600);
  });

  it("falls back to a file card when a photo cannot be loaded", async () => {
    mocks.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "data:image/heic;base64,AAAA" },
    });
    const screen = await openChat([PHOTO]);
    await expect
      .element(screen.getByRole("button", { name: "Open slab.jpg" }))
      .toBeVisible();
  });

  it("uploads a file to the chat's own private folder", async () => {
    const screen = await openChat([]);
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    const files = new DataTransfer();
    files.items.add(new File(["x"], "plan.pdf", { type: "application/pdf" }));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await expect.element(screen.getByText("plan.pdf")).toBeVisible();
    await screen.getByRole("button", { name: "Send message" }).click();

    expect(mocks.from).toHaveBeenCalledWith("chat-files");
    const path = mocks.upload.mock.calls[0][0];
    expect(path).toMatch(/^1\/7\/[\w-]+\.pdf$/);
    await expect
      .poll(() => mocks.rpc.mock.calls[0]?.[1]._attachments[0])
      .toMatchObject({ file_path: path, file_bucket: "chat-files" });
  });

  it("removes the file with its message", async () => {
    const screen = await openChat([
      {
        ...FROM_ME,
        body: "",
        attachments: [
          {
            file_name: "plan.pdf",
            file_url: "",
            file_type: "application/pdf",
            file_path: "1/7/a.pdf",
            file_bucket: "chat-files",
          },
        ],
      },
    ]);
    await screen.getByRole("button", { name: "Reply or react" }).click();
    await screen.getByRole("button", { name: "More message actions" }).click();
    await screen.getByRole("menuitem", { name: "Delete" }).click();
    await screen.getByRole("button", { name: "Delete message" }).click();
    await expect
      .poll(() => mocks.remove.mock.calls[0])
      .toEqual([["1/7/a.pdf"]]);
  });

  it("never opens a script hidden in a message's file link", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const screen = await openChat([
      message(1, {
        attachments: [
          {
            file_name: "bad.pdf",
            file_url: "javascript:alert(1)",
            file_type: "application/pdf",
          },
        ],
      }),
    ]);
    await screen.getByRole("button", { name: "Open bad.pdf" }).click();
    await expect
      .element(screen.getByText(/not available to open/))
      .toBeVisible();
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});
