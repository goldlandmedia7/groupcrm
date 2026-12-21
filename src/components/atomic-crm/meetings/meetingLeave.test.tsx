import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Meeting } from "../types";
import type * as LivekitServiceModule from "./livekitService";

const service = vi.hoisted(() => ({
  fetchMeetingLiveKitToken: vi.fn(),
  moderateMeeting: vi.fn(),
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

const renderHostPanel = async (onEndCall: () => void) => {
  const data = { meetings: [{ ...meeting }], meeting_participants: [] };
  const screen = await render(
    <StoryWrapper data={data}>
      <MeetingPanel
        meeting={meeting}
        canModerate
        externalConnection={connection}
        onEndCall={onEndCall}
      />
    </StoryWrapper>,
  );
  return { screen, data };
};

beforeEach(() => {
  vi.clearAllMocks();
  service.moderateMeeting.mockResolvedValue({ ok: true });
});

describe("Leaving a meeting", () => {
  it("lets the host leave without ending the meeting for the others", async () => {
    const onEndCall = vi.fn();
    const { screen, data } = await renderHostPanel(onEndCall);

    await screen.getByRole("button", { name: "Leave" }).click();

    expect(onEndCall).toHaveBeenCalledOnce();
    expect(service.moderateMeeting).not.toHaveBeenCalled();
    expect(data.meetings[0].status).toBe("live");
  });

  it("asks before ending the meeting for everyone and does nothing on cancel", async () => {
    const onEndCall = vi.fn();
    const { screen } = await renderHostPanel(onEndCall);

    await screen.getByRole("button", { name: "End for everyone" }).click();
    await expect
      .element(screen.getByText("End the meeting for everyone?"))
      .toBeVisible();
    await screen.getByRole("button", { name: "Keep meeting open" }).click();

    expect(service.moderateMeeting).not.toHaveBeenCalled();
    expect(onEndCall).not.toHaveBeenCalled();
  });

  it("ends the meeting for everyone once the host confirms", async () => {
    const onEndCall = vi.fn();
    const { screen } = await renderHostPanel(onEndCall);

    await screen.getByRole("button", { name: "End for everyone" }).click();
    await screen
      .getByRole("dialog")
      .getByRole("button", { name: "End for everyone" })
      .click();

    await vi.waitFor(() =>
      expect(service.moderateMeeting).toHaveBeenCalledWith(
        1,
        "end_room",
        undefined,
      ),
    );
    await vi.waitFor(() => expect(onEndCall).toHaveBeenCalledOnce());
  });
});
