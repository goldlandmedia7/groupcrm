import { useCallback, useEffect, useRef, useState } from "react";
import { isSoundAllowed } from "@/lib/alertSound";
import {
  closeCallNotification,
  showSystemNotification,
} from "@/lib/systemNotification";
import { isInUse } from "../work/raiseAlert";
import {
  RING_SECONDS,
  expireDirectCalls,
  findRingingCallFor,
  getDirectCall,
  getPersonName,
  type DirectCall,
} from "./callsApi";
import { startRingtone } from "./ringtone";

const RING_MS = RING_SECONDS * 1000;
/** How often a ringing call is re-read, in case the caller gave up. */
const RINGING_POLL_MS = 3000;
/** How often to look for a call that the live connection did not deliver. */
const LOOK_POLL_MS = 10_000;
/** How long the browser gets to start the sound before the fallback. */
const SOUND_GRACE_MS = 500;
/** Sent by public/sw-notifications.js when a call is pushed to this device. */
const PUSHED_CALL_MESSAGE = "groupcrm:incoming-call";

export interface Incoming {
  call: DirectCall;
  callerName: string;
}

/**
 * The call ringing for me, if any. Realtime is the fast way in, but a phone or
 * a sleeping laptop drops that connection without telling: a push, a return to
 * the page and a regular look each find the call too.
 */
export function useIncomingCall(userId: string, isBusy: boolean) {
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  // Calls already answered, declined or over: a late reply must not ring again.
  const finished = useRef(new Set<number>());
  const latest = useRef({ incoming, isBusy });
  latest.current = { incoming, isBusy };

  const dismiss = useCallback((callId: number) => {
    finished.current.add(callId);
    setIncoming((current) => (current?.call.id === callId ? null : current));
  }, []);

  const ring = useCallback((call: DirectCall) => {
    if (latest.current.isBusy || finished.current.has(call.id)) return;
    // Ring at once; the name follows.
    setIncoming((current) =>
      current?.call.id === call.id
        ? current
        : { call, callerName: "A colleague" },
    );
    getPersonName(call.caller_id)
      .then((callerName) =>
        setIncoming((current) =>
          current?.call.id === call.id ? { ...current, callerName } : current,
        ),
      )
      .catch(() => undefined);
  }, []);

  const look = useCallback(() => {
    if (latest.current.isBusy || latest.current.incoming) return;
    findRingingCallFor(userId)
      .then((call) => call && ring(call))
      .catch(() => undefined);
  }, [userId, ring]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === PUSHED_CALL_MESSAGE) look();
    };
    const worker = navigator.serviceWorker;
    look();
    const timer = window.setInterval(look, LOOK_POLL_MS);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    window.addEventListener("online", look);
    worker?.addEventListener("message", onMessage);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
      window.removeEventListener("online", look);
      worker?.removeEventListener("message", onMessage);
    };
  }, [look]);

  const call = incoming?.call;
  const callId = call?.id;

  // Ring until the call is answered, given up or over.
  useEffect(() => {
    if (callId === undefined) return;
    const stop = startRingtone();
    return () => {
      stop();
      void closeCallNotification(callId);
    };
  }, [callId]);

  // The browser may keep this page silent until it is tapped. The system's own
  // notification makes a sound anyway.
  useEffect(() => {
    if (!call) return;
    const timer = window.setTimeout(() => {
      if (isSoundAllowed() || !isInUse()) return;
      void showSystemNotification("Incoming call", {
        body: call.mode === "video" ? "Video call" : "Voice call",
        route: "/messages",
        tag: `call-${call.id}`,
        kind: "call",
      });
    }, SOUND_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [call]);

  // Stop when the call is over. The database's clock decides: this device's
  // clock may be wrong, and must not cut a ring short.
  useEffect(() => {
    if (!call) return;
    const shownAt = Date.now();
    const ringsUntil = new Date(call.created_at).getTime() + RING_MS;
    const check = async () => {
      const isTimeUp = Date.now() - shownAt >= RING_MS;
      try {
        if (isTimeUp || Date.now() >= ringsUntil) await expireDirectCalls();
        const current = await getDirectCall(call.id);
        if (current?.status === "ringing" && !isTimeUp) return;
      } catch {
        // Offline for a moment: keep ringing, but never past the ring time.
        if (!isTimeUp) return;
      }
      dismiss(call.id);
    };
    const timer = window.setInterval(check, RINGING_POLL_MS);
    const atEnd = window.setTimeout(
      check,
      Math.min(RING_MS, Math.max(0, ringsUntil - shownAt)),
    );
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(atEnd);
    };
  }, [call, dismiss]);

  return { incoming, ring, look, dismiss };
}
