import { publicSiteUrl } from "@/lib/appPlatform";
import { useState } from "react";
import { useParams, Link } from "react-router";
import {
  useCanAccess,
  useDataProvider,
  useGetIdentity,
  useGetOne,
  useNotify,
} from "ra-core";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Copy,
  Link2,
  MessageCircle,
  Shield,
  CheckCircle2,
  User,
  CalendarPlus,
} from "lucide-react";
import { getAuthUserId } from "../providers/commons/canAccess";
import type { Meeting } from "../types";
import {
  downloadMeetingIcs,
  googleCalendarUrl,
  outlookCalendarUrl,
} from "./meetingCalendar";
import { InviteMembersDialog } from "./InviteMembersDialog";
import { MeetingJoinAction } from "./MeetingJoinAction";
import { MeetingOutcomesCard } from "./MeetingOutcomesCard";
import { LazyMeetingPanel } from "./LazyMeetingPanel";
import { MeetingParticipantsCard } from "./MeetingParticipantsCard";
import { useMeetingParticipants } from "./useMeetingParticipants";
import { CALL_DIALOG_CLASS } from "./callDialog";

export const MeetingDetail = () => {
  const { id } = useParams<{ id: string }>();
  const notify = useNotify();

  const {
    data: meeting,
    isPending,
    error,
    refetch,
  } = useGetOne<Meeting>("meetings", {
    id: id!,
  });

  const [isCallOpen, setIsCallOpen] = useState(false);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const dataProvider = useDataProvider();

  const { data: identity } = useGetIdentity();
  const authUserId = getAuthUserId(identity);
  const { canAccess: canManageMeetings = false } = useCanAccess({
    resource: "meetings",
    action: "manage",
  });
  const { canAccess: canEditMeetings = false } = useCanAccess({
    resource: "meetings",
    action: "edit",
  });
  const isHost = Boolean(authUserId && meeting?.host_id === authUserId);
  const canModerate = isHost || canManageMeetings;
  const isLive = meeting?.status === "live";

  const [myWaitingPoll, setMyWaitingPoll] = useState(false);
  const {
    participants,
    isPending: isParticipantsPending,
    error: participantsError,
    refetch: refetchParticipants,
  } = useMeetingParticipants(id, {
    enabled: Boolean(meeting),
    // Host sees new requests without reloading; an invitee whose request is
    // pending sees the admission without reloading.
    poll: (canModerate && isLive && !isCallOpen) || myWaitingPoll,
  });
  const myStatus =
    participants.find((p) => authUserId && p.user_id === authUserId)
      ?.invite_status ?? null;
  const isWaitingForHost = myStatus === "waiting";
  if (isWaitingForHost !== myWaitingPoll) setMyWaitingPoll(isWaitingForHost);

  if (isPending) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 bg-muted animate-pulse rounded" />
        <div className="h-64 bg-muted animate-pulse rounded-lg" />
      </div>
    );
  }

  if (error || !meeting) {
    return (
      <Card className="p-8 text-center space-y-3 max-w-md mx-auto mt-8">
        <h2 className="text-lg font-semibold">Meeting not found</h2>
        <p className="text-xs text-muted-foreground">
          This meeting record does not exist or is no longer available.
        </p>
        <Link to="/meetings">
          <Button variant="outline" size="sm">
            Back to Meetings
          </Button>
        </Link>
      </Card>
    );
  }

  const handleJoin = async () => {
    // Starting a scheduled meeting makes it live so it appears under "Live".
    if (canModerate && meeting.status === "scheduled") {
      try {
        await dataProvider.update("meetings", {
          id: meeting.id,
          data: { status: "live" },
          previousData: meeting,
        });
        broadcastCrmMutation("meetings");
        refetch();
      } catch (err) {
        notify(
          err instanceof Error
            ? `Could not mark the meeting live: ${err.message}`
            : "Could not mark the meeting live",
          { type: "warning" },
        );
      }
    }
    setIsCallOpen(true);
  };

  const getCompanyLabel = (tenantId: number) => {
    switch (tenantId) {
      case 1:
        return {
          name: "Goldland Contracting LLC",
          code: "GL",
          color: "bg-amber-500/15 text-amber-500 border-amber-500/30",
        };
      case 2:
        return {
          name: "Abbadi Tech Technical Services LLC",
          code: "AT",
          color: "bg-blue-500/15 text-blue-500 border-blue-500/30",
        };
      case 3:
        return {
          name: "Casavera Interiors LLC",
          code: "CV",
          color: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
        };
      default:
        return {
          name: "Group Meeting",
          code: "GP",
          color: "bg-slate-500/15 text-slate-500 border-slate-500/30",
        };
    }
  };

  const comp = getCompanyLabel(meeting.tenant_id);

  const guestUrl = `${publicSiteUrl()}/#/m/${meeting.join_code}`;

  const copyGuestLink = () => {
    navigator.clipboard.writeText(guestUrl);
    notify("Guest meeting link copied to clipboard", { type: "success" });
  };

  const shareOnWhatsApp = () => {
    const text = encodeURIComponent(
      `Hello, please join our meeting "${meeting.title}" using this secure link: ${guestUrl} (Passcode: ${meeting.join_code})`,
    );
    window.open(`https://wa.me/?text=${text}`, "_blank");
  };

  const getStatusBadge = () => {
    switch (meeting.status) {
      case "live":
        return (
          <Badge className="bg-red-500 text-white animate-pulse font-bold text-xs">
            ● LIVE NOW
          </Badge>
        );
      case "scheduled":
        return (
          <Badge
            variant="outline"
            className="bg-blue-500/10 text-blue-400 border-blue-500/30 text-xs"
          >
            Scheduled
          </Badge>
        );
      case "ended":
        return (
          <Badge
            variant="outline"
            className="bg-muted text-muted-foreground text-xs"
          >
            Ended
          </Badge>
        );
      default:
        return null;
    }
  };

  return (
    <div className="w-full space-y-6 pb-12">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <Link
          to="/meetings"
          className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Meetings
        </Link>
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-bold border ${comp.color}`}
        >
          {comp.name}
        </span>
      </div>

      {/* Main Meeting Banner Card */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {getStatusBadge()}
                <span className="text-xs font-mono text-muted-foreground">
                  Passcode: {meeting.join_code}
                </span>
              </div>
              <CardTitle className="text-xl font-bold mt-1">
                {meeting.title}
              </CardTitle>
              <CardDescription className="text-xs mt-1 max-w-2xl">
                {meeting.agenda || "No agenda specified."}
              </CardDescription>
            </div>

            {/* Quick Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <MeetingJoinAction
                meeting={meeting}
                canModerate={canModerate}
                myStatus={myStatus}
                onJoin={() => void handleJoin()}
                onRequested={() => void refetchParticipants()}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={copyGuestLink}
                className="gap-1.5 text-xs"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={shareOnWhatsApp}
                className="gap-1.5 text-xs text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/10"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2 border-t border-border/60 text-xs">
          <div className="space-y-1">
            <span className="text-muted-foreground flex items-center gap-1">
              <Calendar className="h-3 w-3" /> Scheduled Start
            </span>
            <p className="font-semibold">
              {new Date(meeting.scheduled_start).toLocaleString("en-AE", {
                timeZone: "Asia/Dubai",
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-muted-foreground flex items-center gap-1">
              <Clock className="h-3 w-3" /> Timezone
            </span>
            <p className="font-semibold">{meeting.timezone} (Dubai)</p>
          </div>

          <div className="space-y-1">
            <span className="text-muted-foreground flex items-center gap-1">
              <User className="h-3 w-3" /> Host
            </span>
            <p className="font-semibold">
              {meeting.created_by || "Assigned Host"}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-muted-foreground flex items-center gap-1">
              <Shield className="h-3 w-3" /> Guest Admission
            </span>
            <p className="font-semibold capitalize">
              {meeting.guest_access === "waiting_room"
                ? "Waiting Room (Host approves)"
                : meeting.guest_access}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Participants & Outcomes Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <MeetingParticipantsCard
          participants={participants}
          isPending={isParticipantsPending}
          error={participantsError}
          canInvite={
            canModerate &&
            meeting.status !== "ended" &&
            meeting.status !== "cancelled"
          }
          onInvite={() => setIsInviteOpen(true)}
        />

        {/* Action Items / Outcomes */}
        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Decisions & Action Items
              </CardTitle>
              <CardDescription className="text-xs">
                Logged decisions from this meeting session.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-3 text-xs">
              {meeting.outcomes && meeting.outcomes.length > 0 ? (
                meeting.outcomes.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="p-2.5 rounded-md bg-muted/30 border border-border/60 space-y-1"
                  >
                    <p className="font-medium text-foreground">
                      {item.decision}
                    </p>
                    {item.assignee && (
                      <span className="text-[10px] text-primary block">
                        Assigned to: {item.assignee}
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-xs text-muted-foreground italic text-center py-4">
                  No action items logged. Start the call to record live
                  decisions.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Secure Client Link Card */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Link2 className="h-4 w-4 text-primary" />
                Public Client Link
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <p className="text-[11px] text-muted-foreground">
                Clients can join directly from any mobile or desktop browser
                without installing any software:
              </p>
              <div className="p-2 rounded bg-muted font-mono text-[11px] break-all border">
                {guestUrl}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={copyGuestLink}
                className="w-full text-xs mt-1"
              >
                <Copy className="h-3 w-3 mr-1.5" />
                Copy Link to Clipboard
              </Button>
            </CardContent>
          </Card>

          {(meeting.status === "scheduled" || meeting.status === "live") && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <CalendarPlus className="h-4 w-4 text-primary" />
                  Add to calendar
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 text-xs">
                <Button
                  variant="outline"
                  size="sm"
                  className="justify-start text-xs"
                  onClick={() => downloadMeetingIcs(meeting, guestUrl)}
                >
                  Outlook or Apple Calendar (download)
                </Button>
                <a
                  href={googleCalendarUrl(meeting, guestUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "justify-start text-xs",
                  )}
                >
                  Google Calendar
                </a>
                <a
                  href={outlookCalendarUrl(meeting, guestUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "justify-start text-xs",
                  )}
                >
                  Outlook on the web
                </a>
                <p className="text-[11px] text-muted-foreground">
                  The calendar entry includes the join link and passcode, so you
                  can forward it to clients.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <MeetingOutcomesCard
        meetingId={meeting.id}
        tenantId={meeting.tenant_id}
        canEdit={isHost || canEditMeetings}
      />

      {/* In-Call Modal */}
      <Dialog
        // A stray click outside must not drop the call.
        disablePointerDismissal
        open={isCallOpen}
        onOpenChange={setIsCallOpen}
      >
        <DialogContent className={CALL_DIALOG_CLASS}>
          {isCallOpen && (
            <LazyMeetingPanel
              meeting={meeting}
              canModerate={canModerate}
              onEndCall={() => {
                setIsCallOpen(false);
                refetch();
                void refetchParticipants();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {canModerate && (
        <InviteMembersDialog
          meeting={meeting}
          open={isInviteOpen}
          onOpenChange={setIsInviteOpen}
          excludedUserIds={[
            ...participants.flatMap((p) => (p.user_id ? [p.user_id] : [])),
            ...(meeting.host_id ? [String(meeting.host_id)] : []),
          ]}
          onInvited={() => void refetchParticipants()}
        />
      )}
    </div>
  );
};

export default MeetingDetail;
