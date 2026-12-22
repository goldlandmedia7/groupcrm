export interface SystemNotificationOptions {
  body?: string;
  /** App route to open when the notification is tapped, e.g. "/my-day". */
  route?: string;
  /** Notifications with the same tag replace each other. */
  tag?: string;
}

const ICON = "./appIcon/192.png";
const BADGE = "./appIcon/72.png";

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
  { body, route, tag }: SystemNotificationOptions = {},
): Promise<boolean> {
  if (!("Notification" in window) || Notification.permission !== "granted") {
    return false;
  }
  const options: NotificationOptions = {
    body,
    tag,
    icon: ICON,
    badge: BADGE,
    data: route ? { url: routeUrl(route) } : undefined,
  };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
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
