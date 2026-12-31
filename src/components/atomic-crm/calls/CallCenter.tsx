import { useCallback, useEffect, useRef, useState } from "react";
import { useNotify } from "ra-core";
import { closeCallNotification } from "@/lib/systemNotification";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { CALL_DIALOG_CLASS } from "../meetings/callDialog";
import { LazyMeetingPanel } from "../meetings/LazyMeetingPanel";
import { preloadMeetingPanel } from "../meetings/loadMeetingPanel";
import { useWorkContext } from "../work/useWorkData";
import type { Meeting } from "../types";
import {
  RING_SECONDS,
  START_CALL_EVENT,
  answerDirectCall,
  endDirectCall,
  expireDirectCalls,
  findRingingCallFor,
  getCallMeeting,
  getDirectCall,
  getPersonName,
  startDirectCall,
  subscribeToMyCalls,
  type CallMode,
  type DirectCall,
  type StartCallDetail,
} from "./callsApi";
import { IncomingCallCard } from "./IncomingCallCard";
import { OutgoingCallDialog, type OutgoingStatus } from "./OutgoingCallDialog";
import { startRingtone } from "./ringtone";

/** How often the caller re-reads a ringing call (backs up realtime). */
const POLL_MS = 3000;

interface Incoming {
  call: DirectCall;
  callerName: string;
}
interface Outgoing {
  callId: number | null;
  calleeName: string;
  mode: CallMode;
  status: OutgoingStatus;
  error: string | null;
  startedAt: number;
}
interface Active {
  callId: number;
  meeting: Meeting;
  mode: CallMode;
  isHost: boolean;
}

const errorText = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

/** App-wide direct calls: rings me, lets me answer, and runs my calls. */
export function CallCenter() {
  const { userId } = useWorkContext();
  if (!userId || !isSupabaseBackendAvailable()) return null;
  return <LiveCallCenter userId={userId} />;
}

export function LiveCallCenter({ userId }: { userId: string }) {
  const notify = useNotify();
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [active, setActive] = useState<Active | null>(null);
  const [isAnswering, setIsAnswering] = useState(false);

  // Callbacks from realtime read the latest state through refs.
  const state = useRef({ incoming, outgoing, active });
  state.current = { incoming, outgoing, active };

  const showIncoming = useCallback(async (call: DirectCall) => {
    if (state.current.active || state.current.incoming?.call.id === call.id) {
      return;
    }
    const callerName = await getPersonName(call.caller_id);
    setIncoming({ call, callerName });
  }, []);

  const join = useCallback(
    async (call: DirectCall, isHost: boolean) => {
      if (!call.meeting_id) return;
      try {
        const meeting = await getCallMeeting(call.meeting_id);
        setActive({ callId: call.id, meeting, mode: call.mode, isHost });
      } catch (error) {
        notify(errorText(error, "Could not open the call"), { type: "error" });
      }
    },
    [notify],
  );

  // What happened to my outgoing call.
  const settleOutgoing = useCallback(
    (call: DirectCall) => {
      const current = state.current.outgoing;
      if (!current || current.callId !== call.id || call.status === "ringing") {
        return;
      }
      if (call.status === "accepted") {
        setOutgoing(null);
        void join(call, true);
        return;
      }
      setOutgoing({ ...current, status: call.status });
    },
    [join],
  );

  // Live updates for calls I make or receive.
  useEffect(
    () =>
      subscribeToMyCalls(userId, (call) => {
        if (call.callee_id === userId) {
          if (call.status === "ringing") {
            void showIncoming(call);
          } else if (state.current.incoming?.call.id === call.id) {
            setIncoming(null);
          }
        }
        if (call.caller_id === userId) settleOutgoing(call);
        // The other person hung up: close my side of the call too.
        if (
          state.current.active?.callId === call.id &&
          call.status !== "accepted"
        ) {
          setActive(null);
          notify("The call has ended", { type: "info" });
        }
      }),
    [userId, showIncoming, settleOutgoing, notify],
  );

  // A call that started ringing before this page loaded, or while the browser
  // had put this tab to sleep (the alert was then tapped to come back).
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== "visible") return;
      findRingingCallFor(userId)
        .then((call) => call && showIncoming(call))
        .catch(() => undefined);
    };
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [userId, showIncoming]);

  // Fetch the call screen while it rings, so answering opens it at once.
  const isRinging = !!incoming || !!outgoing;
  useEffect(() => {
    if (isRinging) preloadMeetingPanel();
  }, [isRinging]);

  // Ring while a call is waiting for me; give up after the ring time.
  useEffect(() => {
    if (!incoming) return;
    const stop = startRingtone();
    const ageMs = Date.now() - new Date(incoming.call.created_at).getTime();
    const timer = window.setTimeout(
      () => {
        setIncoming(null);
        void expireDirectCalls().catch(() => undefined);
      },
      Math.max(0, RING_SECONDS * 1000 - ageMs),
    );
    return () => {
      stop();
      window.clearTimeout(timer);
      void closeCallNotification(incoming.call.id);
    };
  }, [incoming]);

  // While my call rings, re-read it regularly; after the ring time, close it.
  const outgoingId = outgoing?.status === "ringing" ? outgoing.callId : null;
  useEffect(() => {
    if (outgoingId == null) return;
    const timer = window.setInterval(async () => {
      try {
        const started = state.current.outgoing?.startedAt ?? Date.now();
        if (Date.now() - started > (RING_SECONDS + 2) * 1000) {
          await expireDirectCalls();
        }
        const call = await getDirectCall(outgoingId);
        if (call) settleOutgoing(call);
      } catch {
        // Try again on the next tick; realtime may still deliver.
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [outgoingId, settleOutgoing]);

  const placeCall = useCallback(
    async ({ calleeId, calleeName, mode }: StartCallDetail) => {
      if (state.current.active || state.current.outgoing) {
        notify("Finish your current call first", { type: "warning" });
        return;
      }
      const base: Outgoing = {
        callId: null,
        calleeName,
        mode,
        status: "starting",
        error: null,
        startedAt: Date.now(),
      };
      setOutgoing(base);
      try {
        const callId = await startDirectCall(calleeId, mode);
        setOutgoing((current) =>
          current ? { ...current, callId, status: "ringing" } : current,
        );
      } catch (error) {
        setOutgoing({
          ...base,
          status: "failed",
          error: errorText(error, "The call could not start."),
        });
      }
    },
    [notify],
  );

  // Other screens (Call button, Messenger) ask for calls through an event.
  useEffect(() => {
    const onStart = (event: Event) =>
      void placeCall((event as CustomEvent<StartCallDetail>).detail);
    window.addEventListener(START_CALL_EVENT, onStart);
    return () => window.removeEventListener(START_CALL_EVENT, onStart);
  }, [placeCall]);

  const answer = async (accept: boolean) => {
    if (!incoming) return;
    setIsAnswering(true);
    try {
      const status = await answerDirectCall(incoming.call.id, accept);
      setIncoming(null);
      if (status === "accepted") {
        await join(incoming.call, false);
      } else if (accept) {
        notify("This call has already ended", { type: "info" });
      }
    } catch (error) {
      setIncoming(null);
      notify(errorText(error, "Could not answer the call"), { type: "error" });
    } finally {
      setIsAnswering(false);
    }
  };

  const cancelOutgoing = async () => {
    const callId = state.current.outgoing?.callId;
    setOutgoing(null);
    if (callId != null) await endDirectCall(callId).catch(() => undefined);
  };

  const hangUp = () => {
    const callId = state.current.active?.callId;
    setActive(null);
    if (callId != null) void endDirectCall(callId).catch(() => undefined);
  };

  return (
    <>
      {incoming && !active && (
        <IncomingCallCard
          callerName={incoming.callerName}
          mode={incoming.call.mode}
          isBusy={isAnswering}
          onAccept={() => void answer(true)}
          onDecline={() => void answer(false)}
        />
      )}
      {outgoing && (
        <OutgoingCallDialog
          calleeName={outgoing.calleeName}
          mode={outgoing.mode}
          status={outgoing.status}
          error={outgoing.error}
          onCancel={() => void cancelOutgoing()}
          onClose={() => setOutgoing(null)}
        />
      )}
      {active && (
        <Dialog
          // A stray click outside must not drop the call.
          disablePointerDismissal
          open
          onOpenChange={(open) => {
            if (!open) hangUp();
          }}
        >
          <DialogContent className={CALL_DIALOG_CLASS}>
            <LazyMeetingPanel
              meeting={active.meeting}
              mode={active.mode}
              canModerate={active.isHost}
              onEndCall={hangUp}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
