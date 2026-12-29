import { isNativeApp } from "@/lib/appPlatform";
import { useCallback, useEffect, useState } from "react";

/** Chrome and Edge's install event (not in the TypeScript DOM types). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED_KEY = "connect.installPrompt.dismissedAt";
/** After "Not now", ask again only after this many days. */
export const INSTALL_SNOOZE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export const isStandalone = (): boolean =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** iPhone and iPad Safari have no install event: people add the app by hand. */
export const isIos = (): boolean =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // iPadOS reports itself as a Mac with touch.
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const isSnoozed = (): boolean => {
  const at = Number(localStorage.getItem(DISMISSED_KEY));
  return (
    Number.isFinite(at) &&
    at > 0 &&
    Date.now() - at < INSTALL_SNOOZE_DAYS * DAY_MS
  );
};

export type InstallMode = "prompt" | "ios" | null;

/**
 * Whether to offer installing the app, and how: Chrome's own install dialog
 * where the browser offers one, step-by-step help on iPhone, else nothing.
 */
export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [isHidden, setIsHidden] = useState(
    () => isNativeApp() || isStandalone() || isSnoozed(),
  );

  useEffect(() => {
    const onPrompt = (event: Event) => {
      // Keep the browser's mini bar away; the app offers its own button.
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferred(null);
      setIsHidden(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const mode: InstallMode = isHidden
    ? null
    : deferred
      ? "prompt"
      : isIos()
        ? "ios"
        : null;

  const install = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === "accepted") setIsHidden(true);
  }, [deferred]);

  const dismiss = useCallback(() => {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    setIsHidden(true);
  }, []);

  return { mode, install, dismiss };
}
