import { Loader2, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CallMode, CallStatus } from "./callsApi";

export type OutgoingStatus = "starting" | CallStatus | "failed";

const ENDED_TEXT: Partial<Record<OutgoingStatus, string>> = {
  declined: "declined the call.",
  missed: "did not answer.",
  cancelled: "Call cancelled.",
  ended: "The call has ended.",
};

interface OutgoingCallDialogProps {
  calleeName: string;
  mode: CallMode;
  status: OutgoingStatus;
  error: string | null;
  onCancel: () => void;
  onClose: () => void;
}

/** "Calling X…" while it rings, then why it did not connect. */
export function OutgoingCallDialog({
  calleeName,
  mode,
  status,
  error,
  onCancel,
  onClose,
}: OutgoingCallDialogProps) {
  const isRinging = status === "starting" || status === "ringing";
  const kind = mode === "video" ? "Video call" : "Voice call";
  const ended =
    status === "failed"
      ? (error ?? "The call could not start.")
      : status === "declined" || status === "missed"
        ? `${calleeName} ${ENDED_TEXT[status]}`
        : (ENDED_TEXT[status] ?? "");

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) (isRinging ? onCancel : onClose)();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {isRinging ? `Calling ${calleeName}…` : calleeName}
          </DialogTitle>
          <DialogDescription>
            {status === "starting"
              ? "Connecting…"
              : isRinging
                ? `${kind} · ringing`
                : ended}
          </DialogDescription>
        </DialogHeader>
        {isRinging ? (
          <div className="flex flex-col items-center gap-4 py-2">
            <Loader2
              className="size-8 animate-spin text-muted-foreground"
              aria-hidden
            />
            <Button variant="destructive" onClick={onCancel}>
              <PhoneOff className="size-4" />
              Cancel call
            </Button>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
