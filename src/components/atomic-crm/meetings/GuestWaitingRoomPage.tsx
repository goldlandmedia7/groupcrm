import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Loader2, ShieldCheck, Video, XCircle } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Meeting } from "../types";
import { MeetingPanel } from "./MeetingPanel";
import {
  MeetingAccessError,
  pollGuestLiveKitToken,
  submitGuestJoinRequest,
  type LiveKitConnectionInfo,
} from "./livekitService";

const GUEST_POLL_MS = 3000;

interface StoredGuestTicket {
  meetingId: string;
  participantId: string;
  meetingTitle?: string;
}

// The participant UUID is the guest's capability. Keeping it for the tab's
// lifetime lets a reload resume waiting instead of creating a new request.
const ticketKey = (joinCode: string) => `crm.meeting-guest.${joinCode}`;

function loadTicket(joinCode: string | undefined): StoredGuestTicket | null {
  if (!joinCode) return null;
  try {
    const raw = sessionStorage.getItem(ticketKey(joinCode));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as StoredGuestTicket).meetingId === "string" &&
      typeof (parsed as StoredGuestTicket).participantId === "string"
    ) {
      return parsed as StoredGuestTicket;
    }
  } catch {
    // Corrupt or unavailable storage: start from the form.
  }
  return null;
}

function saveTicket(joinCode: string, ticket: StoredGuestTicket | null) {
  try {
    if (ticket) {
      sessionStorage.setItem(ticketKey(joinCode), JSON.stringify(ticket));
    } else {
      sessionStorage.removeItem(ticketKey(joinCode));
    }
  } catch {
    // Storage unavailable (private mode): resuming after reload is best effort.
  }
}

export const GuestWaitingRoomPage = () => {
  const { joinCode } = useParams<{ joinCode: string }>();

  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [storedTicket] = useState(() => loadTicket(joinCode));
  const [phase, setPhase] = useState<
    "form" | "waiting" | "admitted" | "declined" | "error"
  >(storedTicket ? "waiting" : "form");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [meetingId, setMeetingId] = useState<string | null>(
    storedTicket?.meetingId ?? null,
  );
  const [meetingTitle, setMeetingTitle] = useState<string>(
    storedTicket?.meetingTitle ?? "Client Meeting",
  );

  // Extract tenant ID from joinCode prefix (GL=1, AT=2, CV=3)
  const tenantIdFromJoinCode = joinCode ? joinCode.split("-")[0] : "";
  const tenantMap: Record<string, number> = { GL: 1, AT: 2, CV: 3 };
  const resolvedTenantId = tenantMap[tenantIdFromJoinCode] || 1;
  const [participantId, setParticipantId] = useState<string | null>(
    storedTicket?.participantId ?? null,
  );
  const [connection, setConnection] = useState<LiveKitConnectionInfo | null>(
    null,
  );

  const handleJoinRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName.trim() || !joinCode) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await submitGuestJoinRequest({
        joinCode,
        guestName: guestName.trim(),
        guestEmail: guestEmail.trim() || undefined,
      });

      setMeetingId(res.meeting_id);
      if (res.meeting_title) setMeetingTitle(res.meeting_title);
      setParticipantId(res.participant_id);
      saveTicket(joinCode, {
        meetingId: res.meeting_id,
        participantId: res.participant_id,
        meetingTitle: res.meeting_title,
      });

      if (res.status === "admitted") {
        const tok = await pollGuestLiveKitToken(
          res.meeting_id,
          res.participant_id,
        );
        if (tok.status === "admitted" && tok.token && tok.url && tok.room) {
          setConnection({
            url: tok.url,
            room: tok.room,
            token: tok.token,
            expires_at: tok.expires_at || "",
            meeting_id: res.meeting_id,
          });
          setPhase("admitted");
          return;
        }
      }

      setPhase("waiting");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to join meeting",
      );
      setPhase("error");
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (phase !== "waiting" || !meetingId || !participantId || !joinCode) {
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Self-scheduling poll: the next check starts only after the previous
    // one finished, so slow responses never overlap.
    const check = async () => {
      try {
        const res = await pollGuestLiveKitToken(meetingId, participantId);
        if (cancelled) return;
        if (res.status === "admitted" && res.token && res.url && res.room) {
          setConnection({
            url: res.url,
            room: res.room,
            token: res.token,
            expires_at: res.expires_at || "",
            meeting_id: meetingId,
          });
          setPhase("admitted");
          return;
        }
        if (res.status === "declined") {
          saveTicket(joinCode, null);
          setPhase("declined");
          return;
        }
      } catch (err) {
        if (cancelled) return;
        // Only a definitive "unavailable" ends the wait; network blips retry.
        if (err instanceof MeetingAccessError && err.httpStatus === 404) {
          saveTicket(joinCode, null);
          setErrorMsg(err.message);
          setPhase("error");
          return;
        }
      }
      timer = setTimeout(check, GUEST_POLL_MS);
    };
    timer = setTimeout(check, storedTicket ? 0 : GUEST_POLL_MS);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [phase, meetingId, participantId, joinCode, storedTicket]);

  if (phase === "admitted" && connection && meetingId) {
    const guestMeeting: Meeting = {
      id: meetingId,
      tenant_id: resolvedTenantId,
      title: meetingTitle,
      kind: "scheduled",
      host_id: 0,
      scheduled_start: new Date().toISOString(),
      scheduled_end: new Date().toISOString(),
      timezone: "Asia/Dubai",
      status: "live",
      room_name: connection.room,
      join_code: joinCode || "",
      guest_access: "waiting_room",
      max_guests: 20,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    return (
      <div className="min-h-dvh bg-background p-3 sm:p-4 md:p-8 flex items-center justify-center">
        <div className="w-full max-w-5xl">
          <MeetingPanel
            meeting={guestMeeting}
            mode="video"
            externalConnection={connection}
            isGuest
            onEndCall={() => setPhase("form")}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background flex items-center justify-center p-3 sm:p-4">
      <Card className="w-full max-w-md border-border bg-card shadow-lg">
        <CardHeader className="space-y-1.5 text-center">
          <div className="mx-auto h-11 w-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-1">
            <Video className="h-5 w-5" />
          </div>
          <CardTitle className="text-xl font-bold">
            Group CRM Meeting Room
          </CardTitle>
          <CardDescription className="text-xs">
            Passcode:{" "}
            <span className="font-mono font-semibold">{joinCode}</span>
          </CardDescription>
        </CardHeader>

        <CardContent>
          {phase === "waiting" ? (
            <div className="py-6 text-center space-y-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
              <h3 className="text-sm font-semibold">
                Waiting for host admission...
              </h3>
              <p className="text-xs text-muted-foreground">
                You are in the waiting room for{" "}
                <strong className="text-foreground">{meetingTitle}</strong>. The
                meeting will start automatically as soon as the host admits you.
              </p>
            </div>
          ) : phase === "declined" ? (
            <div className="py-6 text-center space-y-3">
              <XCircle className="h-9 w-9 text-destructive mx-auto" />
              <h3 className="text-sm font-semibold">Entry Declined</h3>
              <p className="text-xs text-muted-foreground">
                The meeting host did not admit this request. Please contact your
                project coordinator for a new link.
              </p>
            </div>
          ) : (
            <form onSubmit={handleJoinRequest} className="space-y-4">
              {errorMsg && (
                <div className="p-2.5 rounded-md bg-destructive/10 border border-destructive/30 text-xs text-destructive">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="guest-name" className="text-xs">
                  Your Full Name *
                </Label>
                <Input
                  id="guest-name"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Tariq Al Mansoor"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="guest-email" className="text-xs">
                  Company / Email (Optional)
                </Label>
                <Input
                  id="guest-email"
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="name@company.ae"
                />
              </div>

              <Button
                type="submit"
                className="w-full gap-2"
                disabled={isSubmitting || !guestName.trim()}
              >
                <ShieldCheck className="h-4 w-4" />
                {isSubmitting ? "Requesting Entry..." : "Request to Join"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
