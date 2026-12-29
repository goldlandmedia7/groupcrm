import { Download, Share, SquarePlus, X } from "lucide-react";
import { useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { useInstallPrompt } from "./useInstallPrompt";

/**
 * A card above the bottom navigation offering to install Connect on the
 * phone. Hidden once installed, when opened as the installed app, or for a
 * month after "Not now".
 */
export function InstallAppPrompt() {
  const { mode, install, dismiss } = useInstallPrompt();
  const { pathname } = useLocation();
  // In a chat the card would cover the box people type in.
  if (!mode || pathname.startsWith("/messages")) return null;

  return (
    <aside
      aria-label="Install the app"
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 rounded-xl border bg-card p-3 text-card-foreground shadow-lg"
    >
      <div className="flex items-start gap-3">
        <img
          src="./appIcon/120.png"
          alt=""
          className="size-10 shrink-0 rounded-lg"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold">Install Connect</p>
          {mode === "prompt" ? (
            <p className="text-xs text-muted-foreground">
              Open it from your home screen like any other app, full screen and
              with notifications.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Tap <Share className="inline size-3.5 align-text-bottom" />{" "}
              <span className="font-medium text-foreground">Share</span> in
              Safari, then{" "}
              <SquarePlus className="inline size-3.5 align-text-bottom" />{" "}
              <span className="font-medium text-foreground">
                Add to Home Screen
              </span>
              .
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Not now"
          className="-me-2 -mt-2 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      {mode === "prompt" && (
        <div className="mt-2.5 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={dismiss}>
            Not now
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => void install()}>
            <Download className="size-3.5" /> Install
          </Button>
        </div>
      )}
    </aside>
  );
}
