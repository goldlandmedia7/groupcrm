// Loaded into the generated service worker (vite.config.ts, workbox.importScripts).
// Shows alerts pushed while Connect is closed (supabase/functions/push-send),
// and opens the page an alert is about when it is tapped.

const CALL_VIBRATION = [600, 300, 600, 300, 600, 300, 600, 300, 600];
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

  await registration.showNotification(text(data.title) ?? "Connect", {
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
  });

  // A call that stopped ringing must not stay on screen as if it still rang.
  if (isCall && tag && alertId && data.ringMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, data.ringMs));
    const open = await registration.getNotifications({ tag });
    open
      .filter((n) => n.data && n.data.alertId === alertId)
      .forEach((n) => n.close());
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
