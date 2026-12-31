import { useMutation } from "@tanstack/react-query";
import { BellOff, BellRing, Send } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { sendTestAlert } from "./pushSubscription";
import { usePushToggle } from "./usePushToggle";

const HINTS: Partial<Record<string, string>> = {
  "needs-install":
    "To get alerts on iPhone, tap Share, then Add to Home Screen, and open Connect from there.",
  blocked:
    "Notifications are blocked. Allow them in this browser's site settings.",
};

/**
 * Bell menu rows that turn alerts on this device on or off, so they arrive
 * even when Connect is closed, and send a test alert.
 */
export function PushNotificationsItem() {
  const { state, isPending, error, toggle } = usePushToggle();
  const test = useMutation({ mutationFn: sendTestAlert });

  if (!state || state === "unsupported") return null;

  const hint = HINTS[state];
  if (hint) {
    return <p className="px-2 py-2 text-xs text-muted-foreground">{hint}</p>;
  }

  const isOn = state === "on";
  const Icon = isOn ? BellOff : BellRing;
  const message = error ?? test.error?.message;
  return (
    <>
      {isOn && (
        <DropdownMenuItem
          closeOnClick={false}
          disabled={test.isPending}
          onClick={() => test.mutate()}
          className="gap-2 text-sm"
        >
          <Send className="size-4" />
          Send a test alert
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        closeOnClick={false}
        disabled={isPending}
        onClick={toggle}
        className="gap-2 text-sm"
      >
        <Icon className="size-4" />
        {isOn
          ? "Turn off alerts on this device"
          : "Get alerts when Connect is closed"}
      </DropdownMenuItem>
      {message ? (
        <p role="alert" className="px-2 pb-2 text-xs text-destructive">
          {message}
        </p>
      ) : (
        test.isSuccess && (
          <p role="status" className="px-2 pb-2 text-xs text-muted-foreground">
            Sent. If nothing appears within a minute, allow notifications for
            this browser in your computer or phone settings.
          </p>
        )
      )}
    </>
  );
}
