import { useEffect, useRef } from "react";

const REALTIME_EVENTS = [
  "group-crm:mutation",
  "group-crm:task-update",
  "group-crm:message-sent",
  "group-crm:activity-update",
] as const;

/**
 * Unified real-time synchronization hook.
 * Listens to in-app mutation broadcasts and cross-tab localStorage updates
 * so every open CRM view stays synchronized without manual page reloads.
 */
export function useRealtimeSync(onSync: () => void) {
  const callbackRef = useRef(onSync);
  callbackRef.current = onSync;

  useEffect(() => {
    const handler = () => {
      callbackRef.current();
    };

    for (const eventName of REALTIME_EVENTS) {
      window.addEventListener(eventName, handler);
    }

    const storageHandler = (e: StorageEvent) => {
      if (e.key && e.key.startsWith("group-crm:")) {
        callbackRef.current();
      }
    };
    window.addEventListener("storage", storageHandler);

    return () => {
      for (const eventName of REALTIME_EVENTS) {
        window.removeEventListener(eventName, handler);
      }
      window.removeEventListener("storage", storageHandler);
    };
  }, []);
}

export function broadcastCrmMutation(resource: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("group-crm:mutation", {
      detail: { resource, at: Date.now() },
    }),
  );
  try {
    localStorage.setItem(
      "group-crm:last-mutation",
      `${resource}:${Date.now()}`,
    );
  } catch {
    // Ignore storage quota errors
  }
}
