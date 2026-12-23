import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { buildSale, StoryWrapper } from "@/test/StoryWrapper";
import type { Conversation, TenantMembership } from "../types";
import type * as ChatApiModule from "./chatApi";
import type * as LivekitServiceModule from "../meetings/livekitService";

const api = vi.hoisted(() => ({
  fetchConversationParticipants: vi.fn(),
  addConversationParticipants: vi.fn(),
  removeConversationParticipant: vi.fn(),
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

import { ConversationMembersDialog } from "./ConversationMembersDialog";
import { NewChannelModal } from "./NewChannelModal";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const COLLEAGUE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OTHER_COMPANY = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const channel: Conversation = {
  id: 7,
  tenant_id: 1,
  type: "channel",
  name: "site-team",
  created_at: "2026-12-17T09:00:00Z",
  unread_count: 0,
};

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
    buildSale({
      id: 1,
      first_name: "Omar",
      last_name: "Owner",
      user_id: OWNER,
    }),
    buildSale({
      id: 2,
      first_name: "Mia",
      last_name: "Member",
      user_id: MEMBER,
    }),
    buildSale({
      id: 3,
      first_name: "Cole",
      last_name: "Colleague",
      user_id: COLLEAGUE,
    }),
    buildSale({
      id: 4,
      first_name: "Abe",
      last_name: "Abbadi",
      user_id: OTHER_COMPANY,
    }),
  ],
  tenant_memberships: [
    membership(1, OWNER, 1),
    membership(2, MEMBER, 1),
    membership(3, COLLEAGUE, 1),
    membership(4, OTHER_COMPANY, 2),
  ],
});

const participantRows = [
  {
    conversation_id: 7,
    user_id: OWNER,
    participant_role: "owner",
    joined_at: "2026-12-17T09:00:00Z",
  },
  {
    conversation_id: 7,
    user_id: MEMBER,
    participant_role: "member",
    joined_at: "2026-12-17T09:01:00Z",
  },
];

describe("ConversationMembersDialog", () => {
  beforeEach(() => {
    api.fetchConversationParticipants.mockReset();
    api.addConversationParticipants.mockReset();
    api.removeConversationParticipant.mockReset();
    api.fetchConversationParticipants.mockResolvedValue(participantRows);
    // Not answering: the dialog falls back to the conversation role.
    api.canManageConversationMembers.mockReset();
    api.canManageConversationMembers.mockRejectedValue(new Error("offline"));
  });

  it("lets someone who may edit the lead manage its discussion without being an owner", async () => {
    api.canManageConversationMembers.mockResolvedValue(true);
    api.fetchConversationParticipants.mockResolvedValue([
      { ...participantRows[1], conversation_id: 9 },
      {
        conversation_id: 9,
        user_id: COLLEAGUE,
        participant_role: "member",
        joined_at: "2026-12-17T09:02:00Z",
      },
    ]);
    api.removeConversationParticipant.mockResolvedValue(undefined);
    const leadChat: Conversation = {
      ...channel,
      id: 9,
      type: "lead",
      name: "Lead: Villa extension",
      discussion_deal_id: 41,
    };
    const screen = await render(
      <StoryWrapper data={seed()}>
        <ConversationMembersDialog
          conversation={leadChat}
          currentUserId={MEMBER}
          isAdministrator={false}
          open
          onOpenChange={() => undefined}
          onLeft={() => undefined}
        />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Add members")).toBeVisible();
    await expect
      .element(screen.getByRole("checkbox", { name: /Omar Owner/ }))
      .toBeVisible();

    await screen.getByRole("button", { name: "Remove Cole Colleague" }).click();
    await expect
      .element(screen.getByText(/cannot rejoin it themselves/))
      .toBeVisible();
    await screen
      .getByRole("button", { name: "Remove from conversation" })
      .click();

    await expect
      .poll(() => api.removeConversationParticipant.mock.calls)
      .toEqual([[9, COLLEAGUE]]);
    expect(api.canManageConversationMembers).toHaveBeenCalledWith(9);
  });

  it("hides management when the server says no, whatever the role", async () => {
    api.canManageConversationMembers.mockResolvedValue(false);
    const screen = await render(
      <StoryWrapper data={seed()}>
        <ConversationMembersDialog
          conversation={channel}
          currentUserId={OWNER}
          isAdministrator={false}
          open
          onOpenChange={() => undefined}
          onLeft={() => undefined}
        />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Mia Member")).toBeVisible();
    await expect
      .poll(() => api.canManageConversationMembers.mock.calls.length)
      .toBe(1);
    await expect.poll(() => screen.getByText("Add members").query()).toBeNull();
    expect(screen.getByRole("button", { name: /^Remove / }).query()).toBeNull();
  });

  it("lets the owner add a colleague from the same company only", async () => {
    api.addConversationParticipants.mockResolvedValue([COLLEAGUE]);
    const screen = await render(
      <StoryWrapper data={seed()}>
        <ConversationMembersDialog
          conversation={channel}
          currentUserId={OWNER}
          isAdministrator={false}
          open
          onOpenChange={() => undefined}
          onLeft={() => undefined}
        />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Mia Member")).toBeVisible();
    await expect.element(screen.getByText("Cole Colleague")).toBeVisible();
    expect(screen.getByText("Abe Abbadi").query()).toBeNull();

    await screen.getByRole("checkbox", { name: /Cole Colleague/ }).click();
    await screen.getByRole("button", { name: "Add (1)" }).click();

    await expect.element(screen.getByText("1 added")).toBeVisible();
    expect(api.addConversationParticipants).toHaveBeenCalledWith(7, [
      COLLEAGUE,
    ]);
  });

  it("lets the owner remove a member but never the owner", async () => {
    api.removeConversationParticipant.mockResolvedValue(undefined);
    const screen = await render(
      <StoryWrapper data={seed()}>
        <ConversationMembersDialog
          conversation={channel}
          currentUserId={OWNER}
          isAdministrator={false}
          open
          onOpenChange={() => undefined}
          onLeft={() => undefined}
        />
      </StoryWrapper>,
    );

    await screen.getByRole("button", { name: "Remove Mia Member" }).click();
    await screen
      .getByRole("button", { name: "Remove from conversation" })
      .click();

    expect(api.removeConversationParticipant).toHaveBeenCalledWith(7, MEMBER);
    expect(
      screen.getByRole("button", { name: /Remove Omar Owner/ }).query(),
    ).toBeNull();
  });

  it("shows a plain member who is in the conversation but no management controls", async () => {
    const onLeft = vi.fn();
    api.removeConversationParticipant.mockResolvedValue(undefined);
    const screen = await render(
      <StoryWrapper data={seed()}>
        <ConversationMembersDialog
          conversation={channel}
          currentUserId={MEMBER}
          isAdministrator={false}
          open
          onOpenChange={() => undefined}
          onLeft={onLeft}
        />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Omar Owner")).toBeVisible();
    expect(screen.getByText("Add members").query()).toBeNull();
    expect(screen.getByRole("button", { name: /^Remove / }).query()).toBeNull();

    await screen.getByRole("button", { name: "Leave" }).click();
    await screen.getByRole("button", { name: "Leave conversation" }).click();

    await expect.poll(() => onLeft.mock.calls.length).toBe(1);
    expect(api.removeConversationParticipant).toHaveBeenCalledWith(7, MEMBER);
  });

  it("explains when members cannot be loaded", async () => {
    api.fetchConversationParticipants.mockRejectedValue(new Error("offline"));
    const screen = await render(
      <StoryWrapper data={seed()}>
        <ConversationMembersDialog
          conversation={channel}
          currentUserId={OWNER}
          isAdministrator={false}
          open
          onOpenChange={() => undefined}
          onLeft={() => undefined}
        />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByText("Members could not be loaded."))
      .toBeVisible();
  });
});

describe("NewChannelModal", () => {
  it("creates a channel in the chosen company with the selected members", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const screen = await render(
      <StoryWrapper data={seed()}>
        <NewChannelModal
          isOpen
          onClose={onClose}
          projects={[]}
          currentUserId={OWNER}
          onCreateChannel={onCreate}
        />
      </StoryWrapper>,
    );

    await screen.getByLabelText("Channel Name *").fill("Site Team");
    await screen.getByRole("checkbox", { name: /Mia Member/ }).click();
    await screen.getByRole("button", { name: "Create Channel" }).click();

    await expect.poll(() => onClose.mock.calls.length).toBe(1);
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 1,
        type: "channel",
        name: "site-team",
        participantIds: [MEMBER],
      }),
    );
  });

  it("stays open so the user can retry when creation fails", async () => {
    const onCreate = vi.fn().mockRejectedValue(new Error("denied"));
    const onClose = vi.fn();
    const screen = await render(
      <StoryWrapper data={seed()}>
        <NewChannelModal
          isOpen
          onClose={onClose}
          projects={[]}
          currentUserId={OWNER}
          onCreateChannel={onCreate}
        />
      </StoryWrapper>,
    );

    await screen.getByLabelText("Channel Name *").fill("ops");
    await screen.getByRole("button", { name: "Create Channel" }).click();

    await expect.poll(() => onCreate.mock.calls.length).toBe(1);
    await expect
      .element(screen.getByRole("button", { name: "Create Channel" }))
      .toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("requires a project for a project thread", async () => {
    const screen = await render(
      <StoryWrapper data={seed()}>
        <NewChannelModal
          isOpen
          onClose={() => undefined}
          projects={[]}
          currentUserId={OWNER}
          onCreateChannel={vi.fn()}
        />
      </StoryWrapper>,
    );

    await screen.getByLabelText("Conversation Scope").selectOptions("project");
    await screen.getByLabelText("Channel Name *").fill("tower-a");

    await expect
      .element(screen.getByRole("button", { name: "Create Channel" }))
      .toBeDisabled();
    await expect
      .element(screen.getByText("No projects in this company"))
      .toBeInTheDocument();
  });
});
