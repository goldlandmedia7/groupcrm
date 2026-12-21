import { useState, useEffect, useCallback } from "react";
import { useNotify } from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useLocalParticipant,
  useParticipants,
  useTracks,
  isTrackReference,
} from "@livekit/components-react";
import "@livekit/components-styles";
import { Track } from "livekit-client";
import {
  AlertTriangle,
  Check,
  FileText,
  Loader2,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Radio,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/admin/confirm";
import { Badge } from "@/components/ui/badge";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import type { Meeting } from "../types";
import {
  admitOrDeclineParticipant,
  fetchMeetingLiveKitToken,
  moderateMeeting,
  type LiveKitConnectionInfo,
  isSupabaseBackendAvailable,
} from "./livekitService";
import { MEETING_BRAND } from "./meetingBrand";
import { useMeetingParticipants } from "./useMeetingParticipants";
import {
  addOutcome,
  listOutcomes,
  OUTCOME_KIND_LABELS,
  OUTCOME_KINDS,
  OUTCOME_TEXT_MAX,
  type OutcomeKind,
} from "./outcomesApi";

interface MeetingPanelProps {
  meeting: Meeting;
  mode?: "video" | "audio";
  onEndCall?: () => void;
  externalConnection?: LiveKitConnectionInfo | null;
  isGuest?: boolean;
  /** Host or meetings.manage holder: sees the waiting room and moderates. */
  canModerate?: boolean;
}

const LiveKitStage = ({
  mode,
  onLeave,
  canModerate,
  onModerate,
}: {
  mode: "video" | "audio";
  onLeave: () => void;
  canModerate: boolean;
  onModerate: (
    action: "remove_participant" | "end_room",
    identity?: string,
  ) => Promise<void>;
}) => {
  const notify = useNotify();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );

  const [isMicOn, setIsMicOn] = useState(true);
  const [isCamOn, setIsCamOn] = useState(mode === "video");
  const [isScreenOn, setIsScreenOn] = useState(false);
  const [isConfirmingEnd, setIsConfirmingEnd] = useState(false);

  const toggleMic = async () => {
    const next = !isMicOn;
    await localParticipant.setMicrophoneEnabled(next);
    setIsMicOn(next);
  };

  const toggleCam = async () => {
    const next = !isCamOn;
    await localParticipant.setCameraEnabled(next);
    setIsCamOn(next);
  };

  const toggleScreen = async () => {
    try {
      const next = !isScreenOn;
      await localParticipant.setScreenShareEnabled(next);
      setIsScreenOn(next);
    } catch {
      notify("Screen share was cancelled or blocked by browser", {
        type: "warning",
      });
    }
  };

  const videoTracks = tracks
    .filter(isTrackReference)
    .filter(
      (t) =>
        (t.source === Track.Source.Camera ||
          t.source === Track.Source.ScreenShare) &&
        !t.publication.isMuted,
    );

  return (
    <div className="flex flex-col h-full min-h-0">
      <RoomAudioRenderer />

      {/* Participant Grid */}
      <div className="flex-1 min-h-0 p-3 bg-muted/20 overflow-y-auto">
        {videoTracks.length > 0 ? (
          <div
            className={`grid gap-2 h-full ${
              videoTracks.length === 1
                ? "grid-cols-1"
                : videoTracks.length === 2
                  ? "grid-cols-1 md:grid-cols-2"
                  : "grid-cols-2 md:grid-cols-3"
            }`}
          >
            {videoTracks.map((trackRef) => (
              <div
                key={`${trackRef.participant.identity}-${trackRef.source}`}
                className="relative rounded-lg overflow-hidden bg-background border border-border min-h-[180px]"
              >
                <VideoTrack
                  trackRef={trackRef}
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-2 left-2 flex items-center gap-1.5 px-2 py-1 rounded bg-background/85 backdrop-blur-sm text-[11px] text-foreground border border-border/60">
                  {trackRef.participant.isMicrophoneEnabled ? (
                    <Mic className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <MicOff className="h-3 w-3 text-destructive" />
                  )}
                  <span>
                    {trackRef.participant.name || trackRef.participant.identity}
                    {trackRef.participant.isLocal ? " (You)" : ""}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="h-full flex flex-wrap items-center justify-center gap-4 p-4">
            {participants.map((p) => (
              <div
                key={p.identity}
                className={`w-40 rounded-xl border p-4 flex flex-col items-center gap-2 bg-card ${
                  p.isSpeaking
                    ? "border-emerald-500 ring-2 ring-emerald-500/30"
                    : "border-border"
                }`}
              >
                <div className="h-14 w-14 rounded-full bg-primary/15 text-primary font-bold text-base flex items-center justify-center">
                  {(p.name || p.identity).slice(0, 2).toUpperCase()}
                </div>
                <span className="text-xs font-semibold text-foreground truncate max-w-full">
                  {p.name || p.identity}
                  {p.isLocal ? " (You)" : ""}
                </span>
                {canModerate && !p.isLocal && (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    className="h-6 px-2 text-[10px]"
                    onClick={() =>
                      void onModerate("remove_participant", p.identity)
                    }
                  >
                    Remove
                  </Button>
                )}
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  {p.isMicrophoneEnabled ? (
                    <>
                      <Mic className="h-3 w-3 text-emerald-500" />
                      <span>{p.isSpeaking ? "Speaking" : "Mic On"}</span>
                    </>
                  ) : (
                    <>
                      <MicOff className="h-3 w-3 text-destructive" />
                      <span>Muted</span>
                    </>
                  )}
                </div>
              </div>
            ))}
            {participants.length === 0 && (
              <div className="text-center text-xs text-muted-foreground space-y-1">
                <Radio className="h-6 w-6 mx-auto text-emerald-500 animate-pulse" />
                <p>Connected to {MEETING_BRAND}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-center gap-2 px-2 sm:px-4 py-3 bg-card border-t border-border shrink-0">
        <Button
          type="button"
          size="sm"
          variant={isMicOn ? "secondary" : "destructive"}
          onClick={toggleMic}
          className="h-11 min-w-11 px-3 sm:h-9 sm:px-3.5 gap-1.5 text-xs"
        >
          {isMicOn ? (
            <Mic className="h-4 w-4" />
          ) : (
            <MicOff className="h-4 w-4" />
          )}
          <span className="max-sm:sr-only">{isMicOn ? "Mute" : "Unmute"}</span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant={isCamOn ? "secondary" : "outline"}
          onClick={toggleCam}
          className="h-11 min-w-11 px-3 sm:h-9 sm:px-3.5 gap-1.5 text-xs"
        >
          {isCamOn ? (
            <Video className="h-4 w-4" />
          ) : (
            <VideoOff className="h-4 w-4" />
          )}
          <span className="max-sm:sr-only">
            {isCamOn ? "Camera On" : "Camera Off"}
          </span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant={isScreenOn ? "default" : "outline"}
          onClick={toggleScreen}
          className="h-11 min-w-11 px-3 sm:h-9 sm:px-3.5 gap-1.5 text-xs"
        >
          <MonitorUp className="h-4 w-4" />
          <span className="max-sm:sr-only">
            {isScreenOn ? "Stop Share" : "Share Screen"}
          </span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="destructive"
          onClick={onLeave}
          className="h-11 min-w-11 px-3 sm:h-9 sm:px-4 gap-1.5 text-xs font-semibold"
        >
          <PhoneOff className="h-4 w-4" />
          <span className="max-sm:sr-only">Leave</span>
        </Button>
        {canModerate && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setIsConfirmingEnd(true)}
            className="h-11 min-w-11 px-3 sm:h-9 sm:px-4 gap-1.5 text-xs font-semibold text-destructive"
          >
            End for everyone
          </Button>
        )}
      </div>
      <Confirm
        isOpen={isConfirmingEnd}
        title="End the meeting for everyone?"
        content="Everyone in the call will be disconnected and the meeting will be marked as ended. To step out and let the others carry on, choose Leave instead."
        confirm="End for everyone"
        cancel="Keep meeting open"
        confirmColor="warning"
        onConfirm={() => {
          setIsConfirmingEnd(false);
          void onModerate("end_room");
        }}
        onClose={() => setIsConfirmingEnd(false)}
      />
    </div>
  );
};

export const MeetingPanel = ({
  meeting,
  mode = "video",
  onEndCall,
  externalConnection = null,
  isGuest = false,
  canModerate = false,
}: MeetingPanelProps) => {
  const notify = useNotify();

  const [seconds, setSeconds] = useState(0);
  const [actionInput, setActionInput] = useState("");
  const [actionKind, setActionKind] = useState<OutcomeKind>("action");
  const [isSavingOutcome, setIsSavingOutcome] = useState(false);
  const queryClient = useQueryClient();
  // The same list as the meeting page's Outcomes card, so anything noted
  // during the call can become a task afterwards.
  const outcomesKey = ["meeting-outcomes", String(meeting.id)];
  const { data: outcomes = [] } = useQuery({
    queryKey: outcomesKey,
    queryFn: () => listOutcomes(meeting.id),
    enabled: !isGuest && isSupabaseBackendAvailable(),
  });
  const [connection, setConnection] = useState<LiveKitConnectionInfo | null>(
    externalConnection,
  );
  const [connectError, setConnectError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(!externalConnection);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const isModerator = canModerate && !isGuest;
  // Waiting room comes from persisted meeting_participants rows, polled while
  // the moderator is in the room (meeting tables are not in Realtime).
  const { waiting, refetch: refetchParticipants } = useMeetingParticipants(
    meeting.id,
    { enabled: isModerator, poll: isModerator && connection !== null },
  );

  const connectToRoom = useCallback(async () => {
    if (externalConnection) {
      setConnection(externalConnection);
      setIsConnecting(false);
      return;
    }
    setIsConnecting(true);
    setConnectError(null);
    try {
      const info = await fetchMeetingLiveKitToken(meeting.id);
      setConnection(info);
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? err.message
          : `Could not connect to ${MEETING_BRAND}. Please try again.`,
      );
    } finally {
      setIsConnecting(false);
    }
  }, [externalConnection, meeting.id]);

  useEffect(() => {
    connectToRoom();
  }, [connectToRoom]);

  useEffect(() => {
    if (!connection) return;
    const timer = setInterval(() => {
      setSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [connection]);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  // Leaving (the Leave button, closing the window or a dropped connection)
  // never ends the meeting for the others: only "End for everyone" does.
  const handleLeave = () => {
    onEndCall?.();
  };

  const handleAddActionItem = async () => {
    const text = actionInput.trim();
    if (!text || isSavingOutcome) return;
    setIsSavingOutcome(true);
    try {
      await addOutcome(meeting.id, actionKind, text);
      setActionInput("");
      await queryClient.invalidateQueries({ queryKey: outcomesKey });
      notify(`${OUTCOME_KIND_LABELS[actionKind]} saved to the meeting`, {
        type: "success",
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save the note", {
        type: "error",
      });
    } finally {
      setIsSavingOutcome(false);
    }
  };

  const handleAdmission = async (
    participantId: string,
    action: "admit" | "decline",
  ) => {
    setDecidingId(participantId);
    try {
      await admitOrDeclineParticipant(meeting.id, participantId, action);
      notify(action === "admit" ? "Participant admitted" : "Request declined", {
        type: "success",
      });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to update participant",
        { type: "error" },
      );
    } finally {
      setDecidingId(null);
      // Refresh in every case: a 409 means someone else already decided.
      void refetchParticipants();
    }
  };

  const handleModerate = async (
    action: "remove_participant" | "end_room",
    participantIdentity?: string,
  ) => {
    try {
      await moderateMeeting(meeting.id, action, participantIdentity);
      notify(
        action === "end_room"
          ? "The meeting has ended for everyone"
          : "Participant removed",
        {
          type: "success",
        },
      );
      if (action === "end_room") {
        broadcastCrmMutation("meetings");
        onEndCall?.();
      }
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Moderation action failed",
        {
          type: "error",
        },
      );
    }
  };

  return (
    <div className="flex flex-col h-[100dvh] sm:h-[min(560px,calc(100dvh-2rem))] sm:min-h-[420px] bg-card text-foreground rounded-none sm:rounded-xl overflow-hidden border border-border shadow-2xl">
      {/* Call Header */}
      <div className="flex flex-wrap items-center justify-between px-4 py-3 pr-12 bg-muted/40 border-b border-border shrink-0 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-2.5 w-2.5 relative shrink-0">
            <span
              className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                connection ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                connection ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
          </span>
          <span className="text-xs font-semibold truncate max-w-[260px]">
            {meeting.title}
          </span>
          <Badge
            variant="outline"
            className="text-[10px] bg-emerald-500/10 text-emerald-500 border-emerald-500/30 shrink-0"
          >
            {mode === "audio" ? "VOICE" : "VIDEO"} · {formatDuration(seconds)}
          </Badge>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-muted-foreground shrink-0">
          <span>Room: {meeting.room_name || meeting.join_code}</span>
        </div>
      </div>

      {/* Main Stage + Outcomes Sidebar */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-3 p-2 sm:p-3 bg-background/60 overflow-y-auto md:overflow-hidden min-h-0">
        <div className="md:col-span-2 relative rounded-lg bg-card border border-border flex flex-col overflow-hidden min-h-[55dvh] md:min-h-0">
          {isConnecting ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground font-medium">
                Connecting to {MEETING_BRAND}…
              </p>
            </div>
          ) : connection ? (
            <LiveKitRoom
              serverUrl={connection.url}
              token={connection.token}
              connect={true}
              video={mode === "video"}
              audio={true}
              onDisconnected={handleLeave}
              className="flex-1 flex flex-col min-h-0"
            >
              <LiveKitStage
                mode={mode}
                onLeave={handleLeave}
                canModerate={canModerate && !isGuest}
                onModerate={handleModerate}
              />
            </LiveKitRoom>
          ) : (
            <div
              className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center"
              role="alert"
            >
              <AlertTriangle className="h-9 w-9 text-amber-500" />
              <h3 className="text-sm font-semibold text-foreground">
                Unable to join the meeting room
              </h3>
              <p className="text-xs text-muted-foreground max-w-md leading-relaxed">
                {connectError ?? "The video service is unavailable."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void connectToRoom()}
                  className="text-xs"
                >
                  Retry
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onEndCall?.()}
                  className="text-xs gap-1.5"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  Close
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar: Waiting Room + Action Items */}
        <div className="flex flex-col bg-card rounded-lg border border-border p-3 space-y-3 min-h-0">
          {isModerator && waiting.length > 0 && (
            <section
              aria-label="Waiting room"
              className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 space-y-2"
            >
              <div
                className="flex items-center justify-between text-[11px] font-semibold text-amber-500"
                role="status"
                aria-live="polite"
              >
                <span className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  Waiting Room ({waiting.length})
                </span>
              </div>
              <ul className="space-y-1.5 max-h-36 overflow-y-auto">
                {waiting.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 text-xs bg-background rounded px-2 py-1.5 border border-border/60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-foreground">
                        {p.displayName}
                      </span>
                      <span className="block truncate text-[10px] text-muted-foreground">
                        {p.isGuest
                          ? `Guest${p.guest_email ? ` · ${p.guest_email}` : ""}`
                          : "Team member"}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={decidingId !== null}
                        onClick={() => void handleAdmission(p.id, "admit")}
                        className="p-1.5 rounded bg-emerald-500/20 text-emerald-500 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Admit ${p.displayName}`}
                        title="Admit"
                      >
                        {decidingId === p.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={decidingId !== null}
                        onClick={() => void handleAdmission(p.id, "decline")}
                        className="p-1.5 rounded bg-destructive/20 text-destructive hover:bg-destructive/30 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Decline ${p.displayName}`}
                        title="Decline"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-primary" />
              Notes & action items
            </span>
            <Badge variant="outline" className="text-[10px]">
              {outcomes.length} items
            </Badge>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs min-h-0">
            {outcomes.length === 0 ? (
              <p className="text-[11px] text-muted-foreground italic text-center py-6">
                Nothing noted yet. Actions you add here can be turned into tasks
                from the meeting page afterwards.
              </p>
            ) : (
              outcomes.map((item) => (
                <div
                  key={item.id}
                  className="p-2 rounded bg-muted/40 border border-border/70 space-y-1"
                >
                  <span className="text-[10px] font-semibold uppercase text-primary">
                    {OUTCOME_KIND_LABELS[item.kind]}
                  </span>
                  <p className="text-foreground font-medium">{item.decision}</p>
                </div>
              ))
            )}
          </div>

          {canModerate && !isGuest && (
            <div className="flex items-center gap-1.5 pt-2 border-t border-border shrink-0">
              <select
                aria-label="Type of note"
                value={actionKind}
                onChange={(e) => setActionKind(e.target.value as OutcomeKind)}
                className="bg-background border border-input rounded-md px-1.5 py-1.5 text-xs"
              >
                {OUTCOME_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {OUTCOME_KIND_LABELS[kind]}
                  </option>
                ))}
              </select>
              <input
                aria-label="Note text"
                maxLength={OUTCOME_TEXT_MAX}
                type="text"
                value={actionInput}
                onChange={(e) => setActionInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddActionItem()}
                placeholder="e.g. Send the revised drawings by Thursday"
                className="flex-1 bg-background border border-input rounded-md px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <Button
                type="button"
                size="sm"
                onClick={handleAddActionItem}
                disabled={isSavingOutcome || !actionInput.trim()}
                className="h-7 px-2.5 text-xs"
              >
                Add
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
