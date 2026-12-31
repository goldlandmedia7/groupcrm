import { useEffect, useState, useSyncExternalStore } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppUpdate } from "./useAppUpdate";

/** After "Later", ask again after this long. */
const LATER_MS = 60 * 60 * 1000;

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

/** A guest is in a meeting there: reloading would drop them from it. */
const isGuestMeeting = () => window.location.hash.startsWith("#/m/");

/**
 * Tells people a new version of Connect is ready, on every page. Below the
 * top bar on phones, where it covers neither the menu nor a chat's text box.
 * Dialogs, such as a call, cover it.
 */
export function UpdatePrompt() {
  const { isReady, update } = useAppUpdate();
  const [isLater, setIsLater] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const isGuest = useSyncExternalStore(subscribeToHash, isGuestMeeting);

  useEffect(() => {
    if (!isLater) return;
    const timer = window.setTimeout(() => setIsLater(false), LATER_MS);
    return () => window.clearTimeout(timer);
  }, [isLater]);

  if (!isReady || isLater || isGuest) return null;

  return (
    <aside
      aria-label="Update Connect"
      className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] z-40 rounded-xl border bg-card p-3 text-card-foreground shadow-lg md:inset-x-auto md:bottom-4 md:right-4 md:top-auto md:w-96"
    >
      <p className="text-sm font-semibold">A new version of Connect is ready</p>
      <p className="text-xs text-muted-foreground">
        Save what you are working on first. Updating takes a few seconds.
      </p>
      <div className="mt-2.5 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setIsLater(true)}>
          Later
        </Button>
        <Button
          size="sm"
          className="gap-1.5"
          disabled={isUpdating}
          onClick={() => {
            setIsUpdating(true);
            void update();
          }}
        >
          <RefreshCw className="size-3.5" /> Update
        </Button>
      </div>
    </aside>
  );
}
