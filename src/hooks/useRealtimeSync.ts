import { useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { CURRENT_SALE_CACHE_KEY } from "@/components/atomic-crm/providers/commons/authSession";
import { isSupabaseBackendAvailable } from "@/components/atomic-crm/meetings/livekitService";

const REALTIME_EVENTS = [
  "group-crm:mutation",
  "group-crm:task-update",
  "group-crm:message-sent",
  "group-crm:activity-update",
  "group-crm:rbac-update",
] as const;

/**
 * Tables whose changes refresh open views. Each must be in the
 * supabase_realtime publication; RLS limits events to rows the user can read.
 */
export const REALTIME_SYNC_TABLES = [
  "sales",
  "tenant_memberships",
  "deals",
  "projects",
  "leads",
  "tasks",
  "meetings",
  "meeting_participants",
] as const;

/** Changes to these invalidate the cached identity and permissions. */
const IDENTITY_TABLES = new Set<string>(["sales", "tenant_memberships"]);

type Listener = () => void;

const listeners = new Set<Listener>();
let sharedChannel: RealtimeChannel | null = null;

function clearCachedIdentity() {
  try {
    localStorage.removeItem(CURRENT_SALE_CACHE_KEY);
  } catch {
    // Storage can be unavailable (private mode); the cache is only an optimisation.
  }
}

function notifyAll() {
  for (const listener of listeners) listener();
}

/**
 * One channel shared by every subscriber. realtime-js returns the existing
 * channel for a repeated topic and throws when postgres_changes bindings are
 * added after subscribe(), so a channel per hook instance crashed any page
 * where two components used this hook, and the first unmount tore it down
 * for the others.
 */
function ensureSharedChannel() {
  if (sharedChannel || !isSupabaseBackendAvailable()) return;
  const supabase = getSupabaseClient();
  let channel = supabase.channel("groupcrm-realtime-sync");
  for (const table of REALTIME_SYNC_TABLES) {
    channel = channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table },
      () => {
        if (IDENTITY_TABLES.has(table)) clearCachedIdentity();
        notifyAll();
      },
    );
  }
  sharedChannel = channel.subscribe();
}

function releaseSharedChannel() {
  if (listeners.size > 0 || !sharedChannel) return;
  const channel = sharedChannel;
  sharedChannel = null;
  void getSupabaseClient().removeChannel(channel);
}

/**
 * Calls `onSync` when CRM data changes: in-app mutation events, other tabs
 * (storage events) and Supabase Realtime database changes.
 */
export function useRealtimeSync(onSync: () => void) {
  const callbackRef = useRef(onSync);
  callbackRef.current = onSync;

  useEffect(() => {
    const listener: Listener = () => callbackRef.current();

    for (const eventName of REALTIME_EVENTS) {
      window.addEventListener(eventName, listener);
    }
    const storageHandler = (e: StorageEvent) => {
      if (e.key?.startsWith("group-crm:")) listener();
    };
    window.addEventListener("storage", storageHandler);

    listeners.add(listener);
    ensureSharedChannel();

    return () => {
      for (const eventName of REALTIME_EVENTS) {
        window.removeEventListener(eventName, listener);
      }
      window.removeEventListener("storage", storageHandler);
      listeners.delete(listener);
      releaseSharedChannel();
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
    // Cross-tab sync is best-effort when storage is unavailable.
  }
}
