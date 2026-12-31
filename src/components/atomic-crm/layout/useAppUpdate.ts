import { useCallback, useEffect, useState } from "react";
import { isNativeApp } from "@/lib/appPlatform";
import { reloadPage } from "@/lib/reloadPage";

/** An app left open all day still learns about a release. */
const CHECK_EVERY_MS = 15 * 60 * 1000;
/** Reload anyway if the new version does not take over in this time. */
const TAKEOVER_MS = 5000;

/**
 * Whether a newer version of Connect is ready, and a way to switch to it. The
 * new service worker waits until someone asks for it (registerType "prompt" in
 * vite.config.ts), so nobody loses a half-filled form.
 *
 * Uses the browser's own API rather than virtual:pwa-register, which does not
 * exist in the phone app build (vite.app.config.ts).
 */
export function useAppUpdate() {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (isNativeApp() || !("serviceWorker" in navigator)) return;
    const { serviceWorker } = navigator;
    const cleanup = new AbortController();
    const { signal } = cleanup;
    let registration: ServiceWorkerRegistration | undefined;
    let hadController = !!serviceWorker.controller;

    // Without an active worker this is the first install, not an update.
    const look = () => {
      if (registration?.waiting && registration.active) setIsReady(true);
    };
    const watchInstalling = () =>
      registration?.installing?.addEventListener("statechange", look, {
        signal,
      });
    const check = () => {
      if (document.visibilityState !== "visible") return;
      // Offline or a server hiccup: the next check tries again.
      void registration?.update().catch(() => undefined);
    };

    // Another tab switched versions: this one still runs the old one.
    serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (hadController) setIsReady(true);
        hadController = true;
      },
      { signal },
    );
    document.addEventListener("visibilitychange", check, { signal });
    const timer = window.setInterval(check, CHECK_EVERY_MS);

    void serviceWorker.ready.then((ready) => {
      if (signal.aborted) return;
      registration = ready;
      registration.addEventListener("updatefound", watchInstalling, { signal });
      watchInstalling();
      look();
      check();
    });

    return () => {
      cleanup.abort();
      window.clearInterval(timer);
    };
  }, []);

  const update = useCallback(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.waiting) {
      reloadPage();
      return;
    }
    const timer = window.setTimeout(reloadPage, TAKEOVER_MS);
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        window.clearTimeout(timer);
        reloadPage();
      },
      { once: true },
    );
    registration.waiting.postMessage({ type: "SKIP_WAITING" });
  }, []);

  return { isReady, update };
}
