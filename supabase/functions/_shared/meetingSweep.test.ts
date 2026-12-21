import { describe, expect, it } from "vitest";
import {
  findEmptyLiveMeetings,
  occupiedRooms,
  START_GRACE_MS,
} from "./meetingSweep";

const NOW = new Date("2026-12-21T12:00:00Z");
const longAgo = new Date(NOW.getTime() - 2 * 60 * 60 * 1000).toISOString();
const justNow = new Date(NOW.getTime() - 60 * 1000).toISOString();

describe("occupiedRooms", () => {
  it("counts only rooms with someone in them, in either field spelling", () => {
    const rooms = occupiedRooms([
      { name: "room-a", num_participants: 2 },
      { name: "room-b", numParticipants: 1 },
      { name: "room-empty", num_participants: 0 },
      { name: "room-unknown" },
    ]);

    expect([...rooms].sort()).toEqual(["room-a", "room-b"]);
  });
});

describe("findEmptyLiveMeetings", () => {
  it("ends a live meeting whose room has nobody in it", () => {
    const ids = findEmptyLiveMeetings(
      [{ id: 7, room_name: "room-gone", updated_at: longAgo }],
      new Set(),
      NOW,
    );

    expect(ids).toEqual([7]);
  });

  it("keeps a meeting that people are still in", () => {
    const ids = findEmptyLiveMeetings(
      [{ id: 8, room_name: "room-a", updated_at: longAgo }],
      new Set(["room-a"]),
      NOW,
    );

    expect(ids).toEqual([]);
  });

  it("gives a meeting that was just started time for the host to connect", () => {
    const ids = findEmptyLiveMeetings(
      [{ id: 9, room_name: "room-new", updated_at: justNow }],
      new Set(),
      NOW,
    );

    expect(ids).toEqual([]);
    expect(START_GRACE_MS).toBeGreaterThan(60 * 1000);
  });
});
