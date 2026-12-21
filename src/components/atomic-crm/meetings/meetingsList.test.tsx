import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Meeting } from "../types";
import type * as LivekitServiceModule from "./livekitService";

const service = vi.hoisted(() => ({ sweepEmptyMeetings: vi.fn() }));

vi.mock("./livekitService", async (importOriginal) => ({
  ...(await importOriginal<typeof LivekitServiceModule>()),
  ...service,
}));

import { MeetingsPage } from "./MeetingsPage";

const inOneDay = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const inOneDayEnd = new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString();

const buildMeeting = (overrides: Partial<Meeting>): Meeting => ({
  id: 1,
  tenant_id: 1,
  title: "Meeting",
  kind: "scheduled",
  host_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  scheduled_start: inOneDay,
  scheduled_end: inOneDayEnd,
  timezone: "Asia/Dubai",
  status: "scheduled",
  room_name: "GL-ROOM-1",
  join_code: "GL-AAAA-BBBB",
  guest_access: "waiting_room",
  max_guests: 20,
  created_at: "2026-12-17T09:00:00Z",
  updated_at: "2026-12-17T09:00:00Z",
  ...overrides,
});

const data = () => ({
  meetings: [
    buildMeeting({ id: 1, title: "Client handover", status: "scheduled" }),
    buildMeeting({
      id: 2,
      title: "Site call in progress",
      status: "live",
      join_code: "GL-CCCC-DDDD",
      room_name: "GL-ROOM-2",
    }),
  ],
  meeting_participants: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  service.sweepEmptyMeetings.mockResolvedValue(0);
});

describe("Meetings list", () => {
  it("keeps calls that are already live out of Upcoming", async () => {
    const screen = await render(
      <StoryWrapper data={data()}>
        <MeetingsPage />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Client handover")).toBeVisible();
    expect(screen.getByText("Site call in progress").query()).toBeNull();
  });

  it("lists upcoming meetings soonest first, with plain timing", async () => {
    const soon = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const screen = await render(
      <StoryWrapper
        data={{
          meetings: [
            buildMeeting({ id: 1, title: "Next week review" }),
            buildMeeting({
              id: 3,
              title: "Quick sync",
              scheduled_start: soon,
              join_code: "GL-EEEE-FFFF",
              room_name: "GL-ROOM-3",
            }),
          ],
          meeting_participants: [],
        }}
      >
        <MeetingsPage />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Starts in 5 min")).toBeVisible();
    const titles = screen
      .getByText(/Quick sync|Next week review/)
      .elements()
      .map((element) => element.textContent);
    expect(titles).toEqual(["Quick sync", "Next week review"]);
  });
});
