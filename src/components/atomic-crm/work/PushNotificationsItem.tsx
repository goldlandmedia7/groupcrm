import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellOff, BellRing } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { disablePush, enablePush, getPushState } from "./pushSubscription";

const queryKey = ["push-state"];

const HINTS: Partial<Record<string, string>> = {
  "needs-install":
    "To get alerts on iPhone, tap Share, then Add to Home Screen, and open Connect from there.",
  blocked:
    "Notifications are blocked. Allow them in this browser's site settings.",
};

/**
 * Bell menu row that turns alerts on this device on or off, so they arrive
 * even when Connect is closed.
 */
export function PushNotificationsItem() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { data: state } = useQuery({ queryKey, queryFn: getPushState });

  const toggle = useMutation({
    mutationFn: () => (state === "on" ? disablePush() : enablePush()),
    onMutate: () => setError(null),
    onError: (e) =>
      setError(e instanceof Error ? e.message : "Something went wrong."),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  if (!state || state === "unsupported") return null;

  const hint = HINTS[state];
  if (hint) {
    return <p className="px-2 py-2 text-xs text-muted-foreground">{hint}</p>;
  }

  const isOn = state === "on";
  const Icon = isOn ? BellOff : BellRing;
  return (
    <>
      <DropdownMenuItem
        closeOnClick={false}
        disabled={toggle.isPending}
        onClick={() => toggle.mutate()}
        className="gap-2 text-sm"
      >
        <Icon className="size-4" />
        {isOn
          ? "Turn off alerts on this device"
          : "Get alerts when Connect is closed"}
      </DropdownMenuItem>
      {error && (
        <p role="alert" className="px-2 pb-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
