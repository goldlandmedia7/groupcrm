// Push notifications that arrive while Connect is closed (Web Push).
// The browser gives us a subscription for this device; we store it through
// crm_save_push_subscription, and the push-send edge function delivers each
// new alert to it. See supabase/migrations/20261223120000_web_push.sql.
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { invokeEdgeFunction } from "../providers/supabase/invokeEdgeFunction";
import { getSupabaseClient } from "../providers/supabase/supabase";

export type PushState =
  /** This browser cannot receive push at all. */
  | "unsupported"
  /** iPhone / iPad: push works only once Connect is added to the Home Screen. */
  | "needs-install"
  /** The person blocked notifications in the browser settings. */
  | "blocked"
  | "off"
  | "on";

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const hasPushApi = () =>
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function getPushState(): Promise<PushState> {
  if (!isSupabaseBackendAvailable()) return "unsupported";
  if (!hasPushApi()) {
    return isIos() && !isStandalone() ? "needs-install" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  return (await currentSubscription()) ? "on" : "off";
}

/** The base64url key from push-config, as the bytes pushManager wants. */
export function decodeServerKey(key: string): Uint8Array<ArrayBuffer> {
  const base64 = key.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) =>
  !!a &&
  a.byteLength === b.byteLength &&
  new Uint8Array(a).every((value, i) => value === b[i]);

async function save(subscription: PushSubscription): Promise<void> {
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error("This browser returned an incomplete subscription.");
  }
  const { error } = await getSupabaseClient().rpc(
    "crm_save_push_subscription",
    {
      _endpoint: json.endpoint,
      _p256dh: json.keys.p256dh,
      _auth: json.keys.auth,
      _user_agent: navigator.userAgent.slice(0, 300),
    },
  );
  if (error) throw new Error("Could not turn on notifications. Try again.");
}

/** Asks for permission, subscribes this device and stores it for the person. */
export async function enablePush(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Notifications are blocked. Allow them in this browser's site settings."
        : "Notifications were not allowed.",
    );
  }
  const { publicKey } = await invokeEdgeFunction<{ publicKey: string }>(
    "push-config",
    {},
  );
  const serverKey = decodeServerKey(publicKey);
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  // A subscription made with an older server key can no longer be used.
  if (
    subscription &&
    !sameKey(subscription.options.applicationServerKey, serverKey)
  ) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: serverKey,
  });
  await save(subscription);
}

/** Stops alerts on this device and forgets it on the server. */
export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await getSupabaseClient()
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", subscription.endpoint);
  await subscription.unsubscribe();
}

/**
 * Re-saves this device for whoever is signed in now, so a shared browser
 * sends alerts to the right person. Never asks for permission.
 */
export async function refreshPushSubscription(): Promise<void> {
  if (!isSupabaseBackendAvailable() || !hasPushApi()) return;
  if (Notification.permission !== "granted") return;
  const subscription = await currentSubscription();
  if (subscription) await save(subscription);
}
