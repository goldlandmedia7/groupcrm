import { playChime } from "@/lib/alertSound";
import { showSystemNotification } from "@/lib/systemNotification";
import type { WorkNotification } from "./workTypes";

export type AlertRow = Pick<
  WorkNotification,
  "id" | "notification_type" | "title" | "body" | "payload"
> & { conversation_id?: number | null };

/** Mirrors tagFor in supabase/functions/_shared/pushPayload.ts. */
export function alertTag(row: AlertRow): string {
  if (row.payload?.call_id) return `call-${row.payload.call_id}`;
  if (row.notification_type === "message" && row.conversation_id) {
    return `chat-${row.conversation_id}`;
  }
  return `alert-${row.id}`;
}

/**
 * Whether the person is looking at Connect right now. A page can be visible
 * behind another program's window, so "not hidden" is not enough.
 */
export const isInUse = () =>
  document.visibilityState === "visible" && document.hasFocus();

/**
 * Tells the person about a new alert while Connect is open: a chime when they
 * are using it, a system notification when they are in another tab or program.
 */
export async function raiseAlert(row: AlertRow, route: string): Promise<void> {
  // The call card rings by itself (calls/useIncomingCall.ts).
  const isCall = row.notification_type === "call_incoming";
  const isShown =
    !isInUse() &&
    (await showSystemNotification(row.title, {
      body: row.body ?? undefined,
      route,
      tag: alertTag(row),
      alertId: row.id,
      kind: isCall ? "call" : undefined,
    }));
  if (!isShown && !isCall) await playChime();
}
