import { WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsOnline } from "./useIsOnline";

/** Tells the person they are offline, so a failed save is not a surprise. */
export function OfflineBanner({ className }: { className?: string }) {
  const isOnline = useIsOnline();
  if (isOnline) return null;
  return (
    <div
      role="status"
      className={cn(
        "flex items-center justify-center gap-2 bg-amber-100 px-3 py-1.5 text-center text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-100",
        className,
      )}
    >
      <WifiOff className="size-3.5 shrink-0" aria-hidden />
      You are offline. Pages already open still show, but changes are not saved
      until you reconnect.
    </div>
  );
}
