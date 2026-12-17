import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { buildSale, StoryWrapper } from "@/test/StoryWrapper";
import type { Meeting, MeetingParticipantRecord } from "../types";
import type * as LivekitServiceModule from "./livekitService";

const service = vi.hoisted(() => ({
  fetchMeetingLiveKitToken: vi.fn(),
  admitOrDeclineParticipant: vi.fn(),
  requestMeetingEntry: vi.fn(),
  moderateMeeting: vi.fn(),
}));

vi.mock("./livekitService", async (importOriginal) => ({
  ...(await importOriginal<typeof LivekitServiceModule>()),
  ...service,
}));

import { MeetingJoinAction } from "./MeetingJoinAction";
import { MeetingPanel } from "./MeetingPanel";
import { MeetingParticipantsCard } from "./MeetingParticipantsCard";
import { useMeetingParticipants } from "./useMeetingParticipants";

const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EMPLOYEE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const buildMeeting = (overrides: Partial<Meeting> = {}): Meeting => ({
  id: 1,
  tenant_id: 1,
  title: "Site review",
  kind: "scheduled",
  host_id: HOST,
  scheduled_start: "2026-12-17T10:00:00Z",
  scheduled_end: "2026-12-17T11:00:00Z",
  timezone: "Asia/Dubai",
  status: "live",
  room_name: "GL-ROOM-test",
  join_code: "GL-ABCD-EFGH",
  guest_access: "waiting_room",
  max_guests: 20,
  created_at: "2026-12-17T09:00:00Z",
  updated_at: "2026-12-17T09:00:00Z",
  ...overrides,
});

const buildParticipant = (
  overrides: Partial<MeetingParticipantRecord>,
): MeetingParticipantRecord => ({
  id: crypto.randomUUID(),
  meeting_id: 1,
  user_id: null,
  guest_name: null,
  guest_email: null,
  role: "guest",
  invite_status: "waiting",
  requested_at: "2026-12-17T10:05:00Z",
  admitted_at: null,
  joined_at: null,
  ...overrides,
});

const seed = () => ({
  sales: [
    buildSale({
      id: 2,
      first_name: "Sara",
      last_name: "Khan",
      user_id: EMPLOYEE,
    }),
  ],
  meeting_participants: [
    buildParticipant({
      id: "11111111-1111-4111-8111-111111111111",
      guest_name: "Client Jane",
      guest_email: "jane@client.test",
    }),
    buildParticipant({
      id: "22222222-2222-4222-8222-222222222222",
      role: "attendee",
      user_id: EMPLOYEE,
    }),
    buildParticipant({
      id: "33333333-3333-4333-8333-333333333333",
      meeting_id: 2,
      guest_name: "Other Meeting Guest",
    }),
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
  service.fetchMeetingLiveKitToken.mockRejectedValue(
    new Error("Video service is not configured"),
  );
});

describe("MeetingPanel waiting room", () => {
  it("lists waiting guests and team members of this meeting only, labelled by type", async () => {
    const screen = await render(
      <StoryWrapper data={seed()}>
        <MeetingPanel meeting={buildMeeting()} canModerate />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Waiting Room (2)")).toBeVisible();
    await expect.element(screen.getByText("Client Jane")).toBeVisible();
    await expect
      .element(screen.getByText("Guest · jane@client.test"))
      .toBeVisible();
    await expect.element(screen.getByText("Sara Khan")).toBeVisible();
    await expect.element(screen.getByText("Team member")).toBeVisible();
    expect(screen.getByText("Other Meeting Guest").query()).toBeNull();
  });

  it("sends the host's decision to the server for the chosen participant", async () => {
    service.admitOrDeclineParticipant.mockResolvedValue({ status: "admitted" });
    const screen = await render(
      <StoryWrapper data={seed()}>
        <MeetingPanel meeting={buildMeeting()} canModerate />
      </StoryWrapper>,
    );

    await screen.getByRole("button", { name: "Admit Sara Khan" }).click();

    await expect
      .poll(() => service.admitOrDeclineParticipant.mock.calls[0])
      .toEqual([1, "22222222-2222-4222-8222-222222222222", "admit"]);
    await expect
      .element(screen.getByText("Participant admitted"))
      .toBeVisible();
  });

  it("reports a failed decision instead of claiming success", async () => {
    service.admitOrDeclineParticipant.mockRejectedValue(
      new Error("Participant was already handled"),
    );
    const screen = await render(
      <StoryWrapper data={seed()}>
        <MeetingPanel meeting={buildMeeting()} canModerate />
      </StoryWrapper>,
    );

    await screen.getByRole("button", { name: "Decline Client Jane" }).click();

    await expect
      .element(screen.getByText("Participant was already handled"))
      .toBeVisible();
    expect(screen.getByText("Request declined").query()).toBeNull();
  });

  it("hides the waiting room from non-moderators", async () => {
    const screen = await render(
      <StoryWrapper data={seed()}>
        <MeetingPanel meeting={buildMeeting()} />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByText("Unable to join the meeting room"))
      .toBeVisible();
    expect(screen.getByText(/Waiting Room/).query()).toBeNull();
  });

  it("shows the token refusal instead of falling back to a public room", async () => {
    service.fetchMeetingLiveKitToken.mockRejectedValue(
      new Error("Waiting for the host to admit you"),
    );
    const screen = await render(
      <StoryWrapper data={seed()}>
        <MeetingPanel meeting={buildMeeting()} />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByText("Waiting for the host to admit you"))
      .toBeVisible();
    expect(document.querySelector("iframe")).toBeNull();
  });
});

const ParticipantsHarness = ({ meetingId }: { meetingId: number }) => {
  const { participants, isPending, error } = useMeetingParticipants(meetingId);
  return (
    <MeetingParticipantsCard
      participants={participants}
      isPending={isPending}
      error={error}
      canInvite={false}
      onInvite={() => {}}
    />
  );
};

describe("meeting participant list", () => {
  it("is read from meeting_participants for the meeting and survives a fresh mount", async () => {
    const screen = await render(
      <StoryWrapper data={seed()}>
        <ParticipantsHarness meetingId={1} />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("2 participants")).toBeVisible();
    await expect.element(screen.getByText("Client Jane")).toBeVisible();
    await expect.element(screen.getByText("Sara Khan")).toBeVisible();
  });

  it("shows the empty state when nobody is invited", async () => {
    const screen = await render(
      <StoryWrapper data={{ meeting_participants: [] }}>
        <ParticipantsHarness meetingId={1} />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByText("No participants invited yet."))
      .toBeVisible();
  });
});

describe("MeetingJoinAction", () => {
  const renderAction = (
    props: Partial<Parameters<typeof MeetingJoinAction>[0]> = {},
  ) => {
    const onJoin = vi.fn();
    const onRequested = vi.fn();
    const result = render(
      <StoryWrapper>
        <MeetingJoinAction
          meeting={buildMeeting()}
          canModerate={false}
          myStatus={null}
          onJoin={onJoin}
          onRequested={onRequested}
          {...props}
        />
      </StoryWrapper>,
    );
    return { result, onJoin, onRequested };
  };

  it("lets the host join directly", async () => {
    const { result, onJoin } = renderAction({ canModerate: true });
    const screen = await result;

    await screen.getByRole("button", { name: "Join Live Call" }).click();

    expect(onJoin).toHaveBeenCalledOnce();
  });

  it("lets an invited employee ask to join, then refreshes their status", async () => {
    service.requestMeetingEntry.mockResolvedValue({ status: "waiting" });
    const { result, onRequested, onJoin } = renderAction({
      myStatus: "invited",
    });
    const screen = await result;

    await screen.getByRole("button", { name: "Ask to join" }).click();

    await expect
      .element(screen.getByText("The host has been asked to let you in"))
      .toBeVisible();
    expect(service.requestMeetingEntry).toHaveBeenCalledWith(1);
    expect(onRequested).toHaveBeenCalled();
    expect(onJoin).not.toHaveBeenCalled();
  });

  it.each([
    ["waiting", "Waiting for the host to admit you…"],
    ["declined", "The host declined your request"],
    [null, "Invitation required"],
  ] as const)(
    "does not let a %s user into the call",
    async (myStatus, label) => {
      const { result } = renderAction({ myStatus });
      const screen = await result;

      await expect
        .element(screen.getByRole("button", { name: label }))
        .toBeDisabled();
    },
  );

  it("lets an admitted employee join", async () => {
    const { result, onJoin } = renderAction({ myStatus: "admitted" });
    const screen = await result;

    await screen.getByRole("button", { name: "Join Live Call" }).click();

    expect(onJoin).toHaveBeenCalledOnce();
  });

  it("offers nothing to join once the meeting has ended", async () => {
    const { result } = renderAction({
      canModerate: true,
      meeting: buildMeeting({ status: "ended" }),
    });
    const screen = await result;

    await expect
      .element(screen.getByRole("button", { name: "Meeting ended" }))
      .toBeDisabled();
  });
});
