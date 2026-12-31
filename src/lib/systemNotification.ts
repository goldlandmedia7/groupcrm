export interface SystemNotificationOptions {
  body?: string;
  /** App route to open when the notification is tapped, e.g. "/my-day". */
  route?: string;
  /** Notifications with the same tag replace each other. */
  tag?: string;
  /** The alert's id: the same alert, also sent as a push, sounds only once. */
  alertId?: string;
  /** "call" stays on screen until answered, dismissed or closed. */
  kind?: string;
}

// Supported by browsers, but missing from TypeScript's DOM types.
type FullNotificationOptions = NotificationOptions & { renotify?: boolean };

interface NotificationData {
  url?: string;
  kind?: string;
  alertId?: string;
}

const ICON = "./appIcon/192.png";
const BADGE = "./appIcon/72.png";

const dataOf = (notification: Notification) =>
  (notification.data ?? {}) as NotificationData;

/** Absolute URL of an app route (the app uses hash routing). */
export const routeUrl = (route: string): string =>
  new URL(`./#${route.startsWith("/") ? route : `/${route}`}`, document.baseURI)
    .href;

/**
 * Shows an operating-system notification when the person has allowed them.
 * Goes through the service worker where there is one: that is the only way
 * an installed app shows notifications on Android and iPhone, and it lets a
 * tap open the right page (see public/sw-notifications.js).
 */
export async function showSystemNotification(
  title: string,
  { body, route, tag, alertId, kind }: SystemNotificationOptions = {},
): Promise<boolean> {
  if (!("Notification" in window) || Notification.permission !== "granted") {
    return false;
  }
  const options: FullNotificationOptions = {
    body,
    tag,
    // A new alert under a tag already on screen must sound again.
    renotify: !!tag,
    requireInteraction: kind === "call",
    icon: ICON,
    badge: BADGE,
    data: { ...(route && { url: routeUrl(route) }), kind, alertId },
  };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      if (tag && alertId) {
        const open = await registration.getNotifications({ tag });
        // Already shown by a push for the same alert.
        if (open.some((n) => dataOf(n).alertId === alertId)) return true;
      }
      await registration.showNotification(title, options);
      return true;
    }
  } catch {
    // Fall back to a page notification below.
  }
  try {
    new Notification(title, options);
    return true;
  } catch {
    // Some mobile browsers only allow service worker notifications.
    return false;
  }
}

/** Takes a ringing call off the screen; a missed-call alert stays. */
export async function closeCallNotification(callId: number): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const open = await registration?.getNotifications({ tag: `call-${callId}` });
    open?.filter((n) => dataOf(n).kind === "call").forEach((n) => n.close());
  } catch {
    // Nothing to close.
  }
}
