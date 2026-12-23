import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { buildSale, StoryWrapper } from "@/test/StoryWrapper";
import type { Conversation, TenantMembership } from "../types";
import type * as ChatApiModule from "./chatApi";
import type * as LivekitServiceModule from "../meetings/livekitService";

const api = vi.hoisted(() => ({
  fetchConversationParticipants: vi.fn(),
  canManageConversationMembers: vi.fn(),
}));

vi.mock("./chatApi", async (importOriginal) => ({
  ...(await importOriginal<typeof ChatApiModule>()),
  ...api,
}));
vi.mock("../meetings/livekitService", async (importOriginal) => ({
  ...(await importOriginal<typeof LivekitServiceModule>()),
  isSupabaseBackendAvailable: () => true,
}));

import { NewDirectMessageDialog } from "./NewDirectMessageDialog";
import { ConversationMembersDialog } from "./ConversationMembersDialog";
import { byLatestActivity, filterMembers } from "./directMessages";

const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SARA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SAMI = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OTHER_COMPANY = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const membership = (
  id: number,
  userId: string,
  tenantId: number,
): TenantMembership => ({
  id,
  user_id: userId,
  tenant_id: tenantId,
  status: "active",
  is_temporary: false,
  effective_from: "2026-01-01T00:00:00Z",
  effective_to: "",
  created_at: "2026-01-01T00:00:00Z",
});

const seed = () => ({
  sales: [
    buildSale({ id: 1, first_name: "Me", last_name: "Myself", user_id: ME }),
    buildSale({
      id: 2,
      first_name: "Sara",
      last_name: "Site",
      email: "sara@example.com",
      user_id: SARA,
    }),
    buildSale({
      id: 3,
      first_name: "Sami",
      last_name: "Sales",
      email: "sami@example.com",
      user_id: SAMI,
    }),
    buildSale({
      id: 4,
      first_name: "Olga",
      last_name: "Other",
      user_id: OTHER_COMPANY,
    }),
  ],
  tenant_memberships: [
    membership(1, ME, 1),
    membership(2, SARA, 1),
    membership(3, SAMI, 1),
    membership(4, OTHER_COMPANY, 2),
  ],
});

const renderDialog = (
  onStart: (tenantId: number, userId: string) => Promise<void>,
  hasConversationWith?: (tenantId: number, userId: string) => boolean,
) =>
  render(
    <StoryWrapper data={seed()}>
      <NewDirectMessageDialog
        open
        onOpenChange={() => undefined}
        currentUserId={ME}
        hasConversationWith={hasConversationWith}
        onStart={onStart}
      />
    </StoryWrapper>,
  );

describe("NewDirectMessageDialog", () => {
  it("offers colleagues of the company, never yourself or other companies", async () => {
    const screen = await renderDialog(async () => undefined);

    await expect.element(screen.getByText("Sara Site")).toBeVisible();
    await expect.element(screen.getByText("Sami Sales")).toBeVisible();
    expect(screen.getByText("Me Myself").query()).toBeNull();
    expect(screen.getByText("Olga Other").query()).toBeNull();
  });

  it("finds a colleague by search and starts the chat with Enter", async () => {
    const onStart = vi.fn(async () => undefined);
    const screen = await renderDialog(onStart);
    await expect.element(screen.getByText("Sara Site")).toBeVisible();

    await screen
      .getByRole("searchbox", { name: "Search colleagues" })
      .fill("sami");
    await expect.poll(() => screen.getByText("Sara Site").query()).toBeNull();
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => onStart.mock.calls).toEqual([[1, SAMI]]);
  });

  it("names the person on the button and says when the chat already exists", async () => {
    const screen = await renderDialog(
      async () => undefined,
      (tenantId, userId) => tenantId === 1 && userId === SARA,
    );

    await screen.getByRole("button", { name: /Sami Sales/ }).click();
    await expect
      .element(screen.getByRole("button", { name: "Message Sami Sales" }))
      .toBeEnabled();

    await screen.getByRole("button", { name: /Sara Site/ }).click();
    await expect
      .element(screen.getByRole("button", { name: "Open chat with Sara Site" }))
      .toBeEnabled();
  });

  it("says so when nobody matches", async () => {
    const screen = await renderDialog(async () => undefined);
    await expect.element(screen.getByText("Sara Site")).toBeVisible();
    await screen.getByRole("searchbox").fill("nobody-here");
    await expect
      .element(screen.getByText("Nobody matches your search."))
      .toBeVisible();
  });
});

describe("direct message members", () => {
  beforeEach(() => {
    api.fetchConversationParticipants.mockReset();
    api.canManageConversationMembers.mockReset();
  });

  it("never offers to remove the other person, only to leave", async () => {
    api.canManageConversationMembers.mockResolvedValue(true);
    api.fetchConversationParticipants.mockResolvedValue([
      {
        conversation_id: 5,
        user_id: ME,
        participant_role: "owner",
        joined_at: "2026-12-23T09:00:00Z",
      },
      {
        conversation_id: 5,
        user_id: SARA,
        participant_role: "member",
        joined_at: "2026-12-23T09:00:00Z",
      },
    ]);
    const dm: Conversation = {
      id: 5,
      tenant_id: 1,
      type: "dm",
      name: "Direct message",
      created_at: "2026-12-23T09:00:00Z",
      unread_count: 0,
    };
    const screen = await render(
      <StoryWrapper data={seed()}>
        <ConversationMembersDialog
          conversation={dm}
          currentUserId={ME}
          isAdministrator={false}
          open
          onOpenChange={() => undefined}
          onLeft={() => undefined}
        />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Sara Site")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Leave" }))
      .toBeVisible();
    expect(screen.getByRole("button", { name: /^Remove / }).query()).toBeNull();
    expect(screen.getByText("Add members").query()).toBeNull();
  });
});

describe("direct message helpers", () => {
  it("matches every word of the search against name and email", () => {
    const people = seed().sales;
    expect(filterMembers(people, "sa site").map((s) => s.first_name)).toEqual([
      "Sara",
    ]);
    expect(filterMembers(people, "example.com")).toHaveLength(2);
    expect(filterMembers(people, "  ")).toHaveLength(4);
  });

  it("lists the most recently active conversation first", () => {
    const at = (id: number, created: string, last?: string): Conversation => ({
      id,
      tenant_id: 1,
      type: "dm",
      created_at: created,
      last_message_at: last,
      unread_count: 0,
    });
    const sorted = [
      at(1, "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"),
      at(2, "2026-12-20T00:00:00Z"),
      at(3, "2026-12-01T00:00:00Z", "2026-12-22T00:00:00Z"),
    ].sort(byLatestActivity);
    expect(sorted.map((c) => c.id)).toEqual([3, 2, 1]);
  });
});
