import { useEffect, useRef } from "react";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { CURRENT_SALE_CACHE_KEY } from "@/components/atomic-crm/providers/commons/authSession";

const REALTIME_EVENTS = [
  "group-crm:mutation",
  "group-crm:task-update",
  "group-crm:message-sent",
  "group-crm:activity-update",
  "group-crm:rbac-update",
] as const;

/**
 * Unified real-time synchronization hook.
 * Listens to in-app mutation broadcasts, cross-tab localStorage updates,
 * and Supabase Realtime postgres_changes (including sales/RBAC updates)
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

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel("groupcrm-realtime-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sales" },
        () => {
          try {
            localStorage.removeItem(CURRENT_SALE_CACHE_KEY);
          } catch {
            // Ignore storage errors
          }
          callbackRef.current();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tenant_memberships" },
        () => {
          try {
            localStorage.removeItem(CURRENT_SALE_CACHE_KEY);
          } catch {
            // Ignore storage errors
          }
          callbackRef.current();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "deals" },
        () => callbackRef.current(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "projects" },
        () => callbackRef.current(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "leads" },
        () => callbackRef.current(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tasks" },
        () => callbackRef.current(),
      )
      .subscribe();

    return () => {
      for (const eventName of REALTIME_EVENTS) {
        window.removeEventListener(eventName, handler);
      }
      window.removeEventListener("storage", storageHandler);
      void supabase.removeChannel(channel);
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
