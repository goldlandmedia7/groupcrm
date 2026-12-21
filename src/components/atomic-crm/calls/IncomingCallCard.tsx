import { Phone, PhoneOff, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CallMode } from "./callsApi";

interface IncomingCallCardProps {
  callerName: string;
  mode: CallMode;
  isBusy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

/** The ringing card, pinned on top of every page while a call rings. */
export function IncomingCallCard({
  callerName,
  mode,
  isBusy,
  onAccept,
  onDecline,
}: IncomingCallCardProps) {
  const kind = mode === "video" ? "Video call" : "Voice call";
  return (
    <div
      role="alertdialog"
      aria-label={`Incoming call from ${callerName}`}
      className="fixed inset-x-3 top-3 z-[60] mx-auto max-w-md rounded-xl border bg-background p-4 shadow-2xl sm:top-6"
    >
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 animate-pulse items-center justify-center rounded-full bg-green-600 text-white">
          {mode === "video" ? (
            <Video className="size-5" />
          ) : (
            <Phone className="size-5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{callerName}</p>
          <p className="text-sm text-muted-foreground">{kind} · ringing…</p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <Button
          variant="destructive"
          className="flex-1"
          disabled={isBusy}
          onClick={onDecline}
        >
          <PhoneOff className="size-4" />
          Decline
        </Button>
        <Button
          className="flex-1 bg-green-600 text-white hover:bg-green-700"
          disabled={isBusy}
          onClick={onAccept}
        >
          <Phone className="size-4" />
          Accept
        </Button>
      </div>
    </div>
  );
}
