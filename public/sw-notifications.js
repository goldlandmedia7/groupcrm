// Loaded into the generated service worker (vite.config.ts, workbox.importScripts).
// Shows alerts pushed while Connect is closed (supabase/functions/push-send),
// and opens the page an alert is about when it is tapped.

const CALL_VIBRATION = [600, 300, 600, 300, 600, 300, 600, 300, 600];
/** How often a call sounds again while it rings. */
const RING_AGAIN_MS = 5000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const text = (value) =>
  typeof value === "string" && value ? value : undefined;

const readPayload = (event) => {
  try {
    return (event.data && event.data.json()) || {};
  } catch {
    return {};
  }
};

// Safari cancels the subscription of a site that gets a push and shows nothing.
const mustAlwaysShow = () =>
  /safari/i.test(self.navigator.userAgent) &&
  !/chrome|chromium|android|edg/i.test(self.navigator.userAgent);

/**
 * Sounds a call again and again, until it is tapped, dismissed, replaced by a
 * missed call, picked up by an open page, or over. Then takes it off screen.
 */
async function keepRinging(title, options, ringMs) {
  const registration = self.registration;
  const onScreen = async () =>
    (await registration.getNotifications({ tag: options.tag })).filter(
      (n) => n.data && n.data.alertId === options.data.alertId,
    );
  let left = ringMs;
  while (left > RING_AGAIN_MS) {
    await wait(RING_AGAIN_MS);
    left -= RING_AGAIN_MS;
    if ((await onScreen()).length === 0) return;
    const windows = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    // iPhones would list every repeat as one more notification.
    if (mustAlwaysShow() || windows.some((client) => client.focused)) continue;
    await registration.showNotification(title, options);
  }
  await wait(left);
  (await onScreen()).forEach((n) => n.close());
}

// The payload is described by PushPayload in _shared/pushPayload.ts.
async function showPushed(data) {
  const registration = self.registration;
  const isCall = data.kind === "call";
  const windows = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  // An open page may have lost its live connection: tell it to ring.
  if (isCall) {
    windows.forEach((client) =>
      client.postMessage({ type: "groupcrm:incoming-call" }),
    );
  }
  // The person is looking at Connect: the page itself rings or chimes.
  if (
    data.kind !== "test" &&
    windows.some((client) => client.focused) &&
    !mustAlwaysShow()
  ) {
    return;
  }

  const tag = text(data.tag);
  const alertId = text(data.alertId);
  const route = text(data.route)?.startsWith("/") ? data.route : "/";
  const shown = tag ? await registration.getNotifications({ tag }) : [];
  const isRepeat =
    !!alertId && shown.some((n) => n.data && n.data.alertId === alertId);

  const title = text(data.title) ?? "Connect";
  const options = {
    body: text(data.body),
    // Same tag as the in-app alert, so an open app never shows it twice.
    tag,
    // A new alert under a tag already on screen must sound again.
    renotify: !!tag && !isRepeat,
    requireInteraction: isCall,
    vibrate: isCall ? CALL_VIBRATION : undefined,
    icon: new URL("appIcon/192.png", registration.scope).href,
    badge: new URL("appIcon/72.png", registration.scope).href,
    data: {
      url: new URL(`./#${route}`, registration.scope).href,
      kind: text(data.kind),
      alertId,
    },
  };
  await registration.showNotification(title, options);

  if (isCall && tag && alertId && data.ringMs > 0) {
    await keepRinging(title, { ...options, renotify: true }, data.ringMs);
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil(showPushed(readPayload(event)));
});

// Tapping a notification opens the page it is about, reusing an open window.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url =
    typeof data.url === "string" &&
    new URL(data.url, self.location.href).origin === self.location.origin
      ? data.url
      : self.registration.scope;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        const open = windows.find((client) =>
          client.url.startsWith(self.registration.scope),
        );
        if (!open) return self.clients.openWindow(url);
        // The answer card shows on every page: keep the person's page.
        if (data.kind === "call") return open.focus();
        return open.focus().then((client) => client.navigate(url));
      }),
  );
});
