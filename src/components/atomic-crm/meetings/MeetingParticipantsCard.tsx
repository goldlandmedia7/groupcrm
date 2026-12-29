import { Loader2, UserPlus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { MeetingInviteStatus } from "../types";
import type { MeetingParticipantView } from "./useMeetingParticipants";

const STATUS_STYLES: Partial<Record<MeetingInviteStatus, string>> = {
  joined: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
  admitted: "bg-blue-500/10 text-blue-500 border-blue-500/30",
  waiting: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  declined: "bg-destructive/10 text-destructive border-destructive/30",
};

interface MeetingParticipantsCardProps {
  participants: MeetingParticipantView[];
  isPending: boolean;
  error: unknown;
  canInvite: boolean;
  onInvite: () => void;
}

export const MeetingParticipantsCard = ({
  participants,
  isPending,
  error,
  canInvite,
  onInvite,
}: MeetingParticipantsCardProps) => (
  <Card className="lg:col-span-2">
    <CardHeader>
      <CardTitle className="text-base flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <Users className="h-4 w-4 text-primary" />
          Attendees & Guests
        </span>
        <span className="flex items-center gap-2">
          <span className="text-xs font-normal text-muted-foreground">
            {participants.length} participant
            {participants.length === 1 ? "" : "s"}
          </span>
          {canInvite && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onInvite}
              className="h-7 gap-1.5 text-xs"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Invite
            </Button>
          )}
        </span>
      </CardTitle>
      <CardDescription className="text-xs">
        Invited team members and external guests, with their admission state.
      </CardDescription>
    </CardHeader>

    <CardContent className="space-y-2.5">
      {isPending ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <p className="text-xs text-destructive text-center py-4" role="alert">
          Participants could not be loaded.
        </p>
      ) : participants.length === 0 ? (
        <p className="text-xs text-muted-foreground italic text-center py-4">
          No participants invited yet.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {participants.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-border/60 bg-muted/20 text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-8 w-8 shrink-0 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-xs">
                  {p.displayName.substring(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">
                    {p.displayName}
                  </p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {p.isGuest
                      ? `Guest${p.guest_email ? ` · ${p.guest_email}` : ""}`
                      : "Team member"}
                    {p.requested_at &&
                      ` · requested ${new Date(
                        p.requested_at,
                      ).toLocaleTimeString("en-AE", {
                        timeZone: "Asia/Dubai",
                        timeStyle: "short",
                      })}`}
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={`text-[10px] capitalize shrink-0 ${
                  STATUS_STYLES[p.invite_status] ??
                  "bg-muted text-muted-foreground"
                }`}
              >
                {p.invite_status}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </CardContent>
  </Card>
);
