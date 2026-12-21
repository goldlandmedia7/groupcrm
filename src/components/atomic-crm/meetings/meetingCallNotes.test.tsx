import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Meeting } from "../types";
import type * as LivekitServiceModule from "./livekitService";

const service = vi.hoisted(() => ({
  fetchMeetingLiveKitToken: vi.fn(),
  moderateMeeting: vi.fn(),
  isSupabaseBackendAvailable: () => true,
}));

// An in-memory stand-in for the meeting_outcomes table.
const outcomes = vi.hoisted(() => {
  const rows: Array<Record<string, unknown>> = [];
  return {
    rows,
    listOutcomes: vi.fn(async () => [...rows]),
    addOutcome: vi.fn(async (meetingId: number, kind: string, text: string) => {
      rows.push({
        id: rows.length + 1,
        meeting_id: meetingId,
        kind,
        decision: text,
        created_by: null,
        created_at: new Date().toISOString(),
        task_id: null,
        task: null,
      });
    }),
  };
});

vi.mock("./outcomesApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listOutcomes: outcomes.listOutcomes,
  addOutcome: outcomes.addOutcome,
}));

vi.mock("./livekitService", async (importOriginal) => ({
  ...(await importOriginal<typeof LivekitServiceModule>()),
  ...service,
}));

// No real video server in unit tests: the room just renders its children.
vi.mock("@livekit/components-react", () => ({
  LiveKitRoom: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  RoomAudioRenderer: () => null,
  VideoTrack: () => null,
  useLocalParticipant: () => ({
    localParticipant: {
      setMicrophoneEnabled: vi.fn(),
      setCameraEnabled: vi.fn(),
      setScreenShareEnabled: vi.fn(),
    },
  }),
  useParticipants: () => [],
  useTracks: () => [],
  isTrackReference: () => true,
}));

import { MeetingPanel } from "./MeetingPanel";

const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const meeting: Meeting = {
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
};

const connection = {
  url: "wss://video.test",
  room: "GL-ROOM-test",
  token: "test-token",
  expires_at: "2026-12-17T12:00:00Z",
  meeting_id: 1,
};

const renderPanel = async (canModerate: boolean) =>
  render(
    <StoryWrapper
      data={{ meetings: [{ ...meeting }], meeting_participants: [] }}
    >
      <MeetingPanel
        meeting={meeting}
        canModerate={canModerate}
        externalConnection={connection}
      />
    </StoryWrapper>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  outcomes.rows.length = 0;
});

describe("Notes during a call", () => {
  it("saves an action item to the meeting's outcomes, where it can become a task", async () => {
    const screen = await renderPanel(true);

    await screen
      .getByLabelText("Note text")
      .fill("Send the revised drawings by Thursday");
    await screen.getByRole("button", { name: "Add", exact: true }).click();

    await expect
      .element(screen.getByText("Send the revised drawings by Thursday"))
      .toBeVisible();
    expect(outcomes.rows).toMatchObject([
      {
        meeting_id: 1,
        kind: "action",
        decision: "Send the revised drawings by Thursday",
      },
    ]);
  });

  it("shows notes to other attendees without letting them edit", async () => {
    outcomes.rows.push({
      id: 1,
      meeting_id: 1,
      kind: "decision",
      decision: "Use the oak finish",
      created_by: null,
      created_at: new Date().toISOString(),
      task_id: null,
      task: null,
    });
    const screen = await renderPanel(false);

    await expect.element(screen.getByText("Use the oak finish")).toBeVisible();
    expect(screen.getByLabelText("Note text").query()).toBeNull();
  });
});
