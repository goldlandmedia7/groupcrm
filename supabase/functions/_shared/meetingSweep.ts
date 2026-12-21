// Decides which meetings marked "live" are really over: their video room has
// nobody in it. LiveKit is the source of truth for who is in a room.

export interface LiveMeeting {
  id: number;
  room_name: string;
  /** When the meeting row last changed, i.e. roughly when it went live. */
  updated_at: string;
}

export interface LiveKitRoom {
  name?: string;
  num_participants?: number;
  numParticipants?: number;
}

/**
 * A meeting that has just been started may not have its room yet (the host
 * is still connecting), so it is left alone for this long.
 */
export const START_GRACE_MS = 10 * 60 * 1000;

/** Room names that have at least one person in them right now. */
export function occupiedRooms(rooms: readonly LiveKitRoom[]): Set<string> {
  return new Set(
    rooms
      .filter(
        (room) =>
          Number(room.num_participants ?? room.numParticipants ?? 0) > 0,
      )
      .flatMap((room) => (room.name ? [room.name] : [])),
  );
}

/** Live meetings whose room is empty or gone, past the start grace period. */
export function findEmptyLiveMeetings(
  meetings: readonly LiveMeeting[],
  occupied: ReadonlySet<string>,
  now: Date,
  graceMs: number = START_GRACE_MS,
): number[] {
  return meetings
    .filter((meeting) => !occupied.has(meeting.room_name))
    .filter((meeting) => {
      const since = Date.parse(meeting.updated_at);
      return Number.isFinite(since) && now.getTime() - since >= graceMs;
    })
    .map((meeting) => meeting.id);
}
