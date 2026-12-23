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
}

export interface PushPayload {
  title: string;
  body?: string;
  /** App route, opened by the service worker when the notification is tapped. */
  route: string;
  /** Same tag as the in-app alert, so the two never show twice. */
  tag: string;
}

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
  const meeting = idOf(payload, "meeting_id");
  if (meeting) return `/meetings/${meeting}/show`;
  if (idOf(payload, "request_id")) return "/users-access?tab=requests";
  if (idOf(payload, "call_id")) return "/messages";
  const deal = idOf(payload, "deal_id");
  if (deal) return `/deals/${deal}/show`;
  const lead = idOf(payload, "lead_id");
  if (lead) return `/leads/${lead}/show`;
  const task = idOf(payload, "task_id");
  if (task) return `/my-day?task=${task}`;
  if (idOf(payload, "report_id")) return "/my-day?tab=reports";
  return "/my-day";
}

export function buildPushPayload(row: NotificationRow): PushPayload {
  const body = row.body?.trim();
  return {
    title: clip(row.title.trim() || "Connect", MAX_TITLE),
    ...(body ? { body: clip(body, MAX_BODY) } : {}),
    route: routeFor(row),
    tag: `alert-${row.id}`,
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
