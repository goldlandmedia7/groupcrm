import * as React from "react";

const MOBILE_BREAKPOINT = 768;
const NARROW_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;
const TOUCH_QUERY = "(pointer: coarse)";

/**
 * A phone stays a phone when it is turned sideways: its window becomes wider
 * than the breakpoint, but its screen's short side does not change. Without
 * this, rotating swaps the whole app tree and loses unsaved forms and calls.
 * The screen is used, not the window height, because the on-screen keyboard
 * can shrink the window.
 */
const getIsMobile = (): boolean =>
  window.innerWidth < MOBILE_BREAKPOINT ||
  (window.matchMedia(TOUCH_QUERY).matches &&
    Math.min(window.screen.width, window.screen.height) < MOBILE_BREAKPOINT);

const subscribe = (onChange: () => void): (() => void) => {
  const queries = [NARROW_QUERY, TOUCH_QUERY].map((q) => window.matchMedia(q));
  queries.forEach((query) => query.addEventListener("change", onChange));
  return () =>
    queries.forEach((query) => query.removeEventListener("change", onChange));
};

/** Known from the first render, so a phone never mounts the desktop app first. */
export function useIsMobile(): boolean {
  return React.useSyncExternalStore(subscribe, getIsMobile);
}
