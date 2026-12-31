import { useState } from "react";
import { BellRing, X } from "lucide-react";
import { useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usePushToggle } from "./usePushToggle";

const SNOOZED_KEY = "connect.alertsPrompt.dismissedAt";
/** After "Not now", ask again only after this many days. */
const SNOOZE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const isSnoozed = () =>
  Date.now() - Number(localStorage.getItem(SNOOZED_KEY)) < SNOOZE_DAYS * DAY_MS;

/**
 * A bar asking people to turn alerts on for this device. Without it, calls
 * and messages stay silent while Connect is closed and nobody knows why.
 */
export function AlertsPrompt({ className }: { className?: string }) {
  const { state, isOptedOut, isPending, error, toggle } = usePushToggle();
  const [isHidden, setIsHidden] = useState(isSnoozed);
  const { pathname } = useLocation();

  // A chat fills the whole screen: the bar would push its text box off it.
  if (isHidden || isOptedOut || pathname.startsWith("/messages")) return null;
  if (state !== "off" && state !== "blocked") return null;

  const dismiss = () => {
    localStorage.setItem(SNOOZED_KEY, String(Date.now()));
    setIsHidden(true);
  };

  return (
    <aside
      aria-label="Turn on alerts"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-primary/10 px-3 py-2 text-sm sm:px-6",
        className,
      )}
    >
      <BellRing className="size-4 shrink-0 text-primary" aria-hidden />
      <p className="min-w-0 flex-1 basis-48">
        {state === "blocked"
          ? "Notifications are blocked, so you will miss calls and messages. Click the icon beside the web address and allow notifications."
          : "Get calls, messages and reminders on this device, even when Connect is closed."}
        {error && (
          <span role="alert" className="block text-xs text-destructive">
            {error}
          </span>
        )}
      </p>
      <div className="flex items-center gap-1">
        {state === "off" && (
          <Button size="sm" disabled={isPending} onClick={toggle}>
            Turn on alerts
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          aria-label="Not now"
          onClick={dismiss}
        >
          <X className="size-4" />
        </Button>
      </div>
    </aside>
  );
}
