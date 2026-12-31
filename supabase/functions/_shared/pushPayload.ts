// What a push notification shows and which page it opens. Pure, so the
// edge function and its tests share it. Kept short on purpose: the payload
// travels encrypted through the browser's push service (Google, Apple,
// Mozilla), and a lock screen only shows a couple of lines anyway.

export interface NotificationRow {
  id: string;
  notification_type: string;
  title: string;
  body: string | null;
  conversation_id: number | null;
  payload: Record<string, unknown> | null;
  created_at: string;
}

/** Decides how loudly a device shows an alert. */
export type AlertKind = "call" | "message" | "test" | "alert";

export interface PushPayload {
  title: string;
  body?: string;
  /** App route, opened by the service worker when the notification is tapped. */
  route: string;
  /** Same tag as the in-app alert, so the two never show twice. */
  tag: string;
  kind: AlertKind;
  alertId: string;
  /** Calls only: how much longer the call rings. */
  ringMs?: number;
}

/** How long a call rings (matches crm_expire_direct_calls and callsApi.ts). */
const RING_MS = 45_000;
/** Alerts older than a day are not worth showing. */
const DEFAULT_TTL_SECONDS = 24 * 60 * 60;
/** Whole pages an alert may point at; mirrors the notification bell. */
const PAGE_PATHS = new Set(["/my-day", "/deals", "/invoices"]);

const MAX_TITLE = 80;
const MAX_BODY = 160;

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const idOf = (payload: Record<string, unknown> | null, key: string) => {
  const value = payload?.[key];
  return typeof value === "number" ||
    (typeof value === "string" && /^\d+$/.test(value))
    ? String(value)
    : null;
};

/** The page an alert is about; mirrors the notification bell's links. */
export function routeFor(row: NotificationRow): string {
  const payload = row.payload ?? {};
  if (
    row.conversation_id &&
    (row.notification_type === "message" ||
      row.notification_type === "conversation_added")
  ) {
    return `/messages?c=${row.conversation_id}`;
  }
  if (typeof payload.path === "string" && PAGE_PATHS.has(payload.path)) {
    return payload.path;
  }
  // Before the meeting: a call has one too, but is answered from the card
  // that shows on every page, not from the meeting's own page.
  if (idOf(payload, "call_id")) return "/messages";
  const meeting = idOf(payload, "meeting_id");
  if (meeting) return `/meetings/${meeting}/show`;
  if (idOf(payload, "request_id")) return "/users-access?tab=requests";
  const project = idOf(payload, "project_id");
  if (project) return `/projects/${project}/show`;
  const deal = idOf(payload, "deal_id");
  if (deal) return `/deals/${deal}/show`;
  const lead = idOf(payload, "lead_id");
  if (lead) return `/leads/${lead}/show`;
  const task = idOf(payload, "task_id");
  if (task) return `/my-day?task=${task}`;
  if (idOf(payload, "report_id")) return "/my-day?tab=reports";
  if (idOf(payload, "shift_id")) return "/my-day?tab=shifts";
  return "/my-day";
}

export function kindOf(row: NotificationRow): AlertKind {
  switch (row.notification_type) {
    case "call_incoming":
      return "call";
    case "message":
      return "message";
    case "test_alert":
      return "test";
    default:
      return "alert";
  }
}

/**
 * Alerts with the same tag replace each other: a missed call replaces the
 * ringing one, and a chat keeps one alert. Mirrors alertTag in the web app.
 */
export function tagFor(row: NotificationRow): string {
  const call = idOf(row.payload, "call_id");
  if (call) return `call-${call}`;
  if (row.notification_type === "message" && row.conversation_id) {
    return `chat-${row.conversation_id}`;
  }
  return `alert-${row.id}`;
}

const ringLeft = (row: NotificationRow, now: number): number =>
  Math.min(RING_MS, new Date(row.created_at).getTime() + RING_MS - now);

/**
 * How long the push service may hold the alert for a device that is offline.
 * 0 means it is already too late: a call that stopped ringing is not sent.
 */
export function ttlSecondsFor(row: NotificationRow, now: number): number {
  return kindOf(row) === "call"
    ? Math.max(0, Math.ceil(ringLeft(row, now) / 1000))
    : DEFAULT_TTL_SECONDS;
}

export function buildPushPayload(
  row: NotificationRow,
  now: number,
): PushPayload {
  const body = row.body?.trim();
  const kind = kindOf(row);
  return {
    title: clip(row.title.trim() || "Connect", MAX_TITLE),
    ...(body ? { body: clip(body, MAX_BODY) } : {}),
    route: routeFor(row),
    tag: tagFor(row),
    kind,
    alertId: row.id,
    ...(kind === "call" ? { ringMs: Math.max(0, ringLeft(row, now)) } : {}),
  };
}

/** Compares secrets without leaking how many characters matched. */
export function secretsMatch(
  given: string | null,
  expected: string | undefined,
): boolean {
  if (!given || !expected) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/** A push service answer that means the device is gone for good. */
export const isExpiredSubscription = (status: number): boolean =>
  status === 404 || status === 410;
