// INTERNAL endpoint (gateway verify_jwt = false), called only by the database
// trigger crm_push_notification through pg_net with the shared secret in
// x-push-secret. Delivers one user_notifications row to every device its
// recipient turned notifications on for, and forgets devices that are gone.
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import {
  buildPushPayload,
  isExpiredSubscription,
  secretsMatch,
  ttlSecondsFor,
  type NotificationRow,
} from "../_shared/pushPayload.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A device that keeps failing is dropped after this many attempts. */
const MAX_FAILURES = 10;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

let vapidKeys: Promise<CryptoKeyPair> | null = null;
const loadVapidKeys = () =>
  (vapidKeys ??= webpush.importVapidKeys(
    JSON.parse(Deno.env.get("VAPID_KEYS_JSON") ?? "null"),
    { extractable: false },
  ));

interface SubscriptionRow {
  id: number;
  endpoint: string;
  p256dh: string;
  auth_secret: string;
  failure_count: number;
}

async function deliver(
  subscription: SubscriptionRow,
  message: string,
  urgency: webpush.Urgency,
  ttl: number,
): Promise<"sent" | "removed" | "failed"> {
  // A new application server per message gives each one fresh encryption keys.
  const server = await webpush.ApplicationServer.new({
    contactInformation: Deno.env.get("VAPID_SUBJECT") ?? "",
    vapidKeys: await loadVapidKeys(),
  });
  try {
    await server
      .subscribe({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret },
      })
      .pushTextMessage(message, { ttl, urgency });
    await supabaseAdmin
      .from("push_subscriptions")
      .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
      .eq("id", subscription.id);
    return "sent";
  } catch (error) {
    const status =
      error instanceof webpush.PushMessageError ? error.response.status : 0;
    if (
      isExpiredSubscription(status) ||
      subscription.failure_count + 1 >= MAX_FAILURES
    ) {
      await supabaseAdmin
        .from("push_subscriptions")
        .delete()
        .eq("id", subscription.id);
      return "removed";
    }
    console.error("push failed", { status, subscription: subscription.id });
    await supabaseAdmin
      .from("push_subscriptions")
      .update({ failure_count: subscription.failure_count + 1 })
      .eq("id", subscription.id);
    return "failed";
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST")
    return json(405, { message: "Method Not Allowed" });
  if (
    !secretsMatch(
      req.headers.get("x-push-secret"),
      Deno.env.get("PUSH_WEBHOOK_SECRET"),
    )
  ) {
    return json(401, { message: "Unauthorized" });
  }
  if (!Deno.env.get("VAPID_KEYS_JSON") || !Deno.env.get("VAPID_SUBJECT")) {
    console.error("push-send is missing VAPID_KEYS_JSON or VAPID_SUBJECT");
    return json(500, { message: "Push is not configured" });
  }

  let notificationId: unknown;
  try {
    notificationId = (await req.json())?.notification_id;
  } catch {
    return json(400, { message: "Invalid body" });
  }
  if (typeof notificationId !== "string" || !UUID.test(notificationId)) {
    return json(400, { message: "Invalid notification id" });
  }

  const { data: row, error } = await supabaseAdmin
    .from("user_notifications")
    .select(
      "id, user_id, notification_type, title, body, conversation_id, payload, read_at, created_at",
    )
    .eq("id", notificationId)
    .maybeSingle();
  if (error) {
    console.error("push notification lookup failed", { code: error.code });
    return json(500, { message: "Could not load the notification" });
  }
  // Already read (e.g. on another open device) or gone: nothing to show.
  if (!row || row.read_at) return json(200, { sent: 0 });
  const now = Date.now();
  const ttl = ttlSecondsFor(row as NotificationRow, now);
  if (ttl <= 0) return json(200, { sent: 0 });

  const { data: subscriptions, error: subscriptionError } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth_secret, failure_count")
    .eq("user_id", row.user_id)
    .limit(20);
  if (subscriptionError) {
    console.error("push subscription lookup failed", {
      code: subscriptionError.code,
    });
    return json(500, { message: "Could not load devices" });
  }

  const message = JSON.stringify(buildPushPayload(row as NotificationRow, now));
  const urgency = ["call_incoming", "message", "test_alert"].includes(
    row.notification_type,
  )
    ? webpush.Urgency.High
    : webpush.Urgency.Normal;
  const outcomes = await Promise.all(
    (subscriptions ?? []).map((subscription) =>
      deliver(subscription as SubscriptionRow, message, urgency, ttl),
    ),
  );
  return json(200, {
    sent: outcomes.filter((o) => o === "sent").length,
    removed: outcomes.filter((o) => o === "removed").length,
    failed: outcomes.filter((o) => o === "failed").length,
  });
});
