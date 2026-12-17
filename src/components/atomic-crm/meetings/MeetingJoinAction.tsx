import { useState } from "react";
import { useNotify } from "ra-core";
import { Hourglass, Loader2, Lock, Video, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Meeting, MeetingInviteStatus } from "../types";
import { requestMeetingEntry } from "./livekitService";

interface MeetingJoinActionProps {
  meeting: Meeting;
  /** Host or meetings.manage holder: enters directly. */
  canModerate: boolean;
  /** The caller's own invitation status, or null when not invited. */
  myStatus: MeetingInviteStatus | null;
  onJoin: () => void;
  onRequested: () => void;
}

const isClosed = (status: Meeting["status"]) =>
  status === "ended" || status === "cancelled" || status === "missed";

/**
 * The join control for the signed-in user. Mirrors the server rule in
 * meeting-token: moderators join; invitees request entry, wait for the host,
 * then join once admitted. The server is the authority either way.
 */
export const MeetingJoinAction = ({
  meeting,
  canModerate,
  myStatus,
  onJoin,
  onRequested,
}: MeetingJoinActionProps) => {
  const notify = useNotify();
  const [isRequesting, setIsRequesting] = useState(false);

  if (isClosed(meeting.status)) {
    return (
      <Button disabled variant="outline" className="gap-2 text-xs">
        <Lock className="h-4 w-4" />
        Meeting {meeting.status}
      </Button>
    );
  }

  if (canModerate || myStatus === "admitted" || myStatus === "joined") {
    return (
      <Button
        onClick={onJoin}
        className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
      >
        <Video className="h-4 w-4" />
        {meeting.status === "live" ? "Join Live Call" : "Start Meeting Call"}
      </Button>
    );
  }

  if (myStatus === "invited") {
    const handleRequest = async () => {
      setIsRequesting(true);
      try {
        await requestMeetingEntry(meeting.id);
        notify("The host has been asked to let you in", { type: "info" });
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not request entry", {
          type: "error",
        });
      } finally {
        setIsRequesting(false);
        onRequested();
      }
    };
    return (
      <Button
        onClick={() => void handleRequest()}
        disabled={isRequesting}
        className="gap-2 text-xs font-bold"
      >
        {isRequesting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Video className="h-4 w-4" />
        )}
        Ask to join
      </Button>
    );
  }

  if (myStatus === "waiting") {
    return (
      <Button
        disabled
        variant="outline"
        className="gap-2 text-xs"
        aria-live="polite"
      >
        <Hourglass className="h-4 w-4 animate-pulse" />
        Waiting for the host to admit you…
      </Button>
    );
  }

  if (myStatus === "declined" || myStatus === "removed") {
    return (
      <Button disabled variant="outline" className="gap-2 text-xs">
        <XCircle className="h-4 w-4" />
        The host declined your request
      </Button>
    );
  }

  return (
    <Button disabled variant="outline" className="gap-2 text-xs">
      <Lock className="h-4 w-4" />
      Invitation required
    </Button>
  );
};
