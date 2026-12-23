// Loaded into the generated service worker (vite.config.ts, workbox.importScripts).
// Shows alerts pushed while Connect is closed (supabase/functions/push-send),
// and opens the page an alert is about when it is tapped.

// The payload is { title, body?, route, tag } from _shared/pushPayload.ts.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title =
    typeof data.title === "string" && data.title ? data.title : "Connect";
  const route =
    typeof data.route === "string" && data.route.startsWith("/")
      ? data.route
      : "/";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : undefined,
      // Same tag as the in-app alert, so an open app never shows it twice.
      tag: typeof data.tag === "string" ? data.tag : undefined,
      icon: new URL("appIcon/192.png", self.registration.scope).href,
      badge: new URL("appIcon/72.png", self.registration.scope).href,
      data: { url: new URL(`./#${route}`, self.registration.scope).href },
    }),
  );
});

// Tapping a notification opens the page it is about, reusing an open window.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data && event.notification.data.url;
  const url =
    typeof target === "string" &&
    new URL(target, self.location.href).origin === self.location.origin
      ? target
      : self.registration.scope;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        const open = windows.find((client) =>
          client.url.startsWith(self.registration.scope),
        );
        if (open) {
          return open.focus().then((client) => client.navigate(url));
        }
        return self.clients.openWindow(url);
      }),
  );
});
