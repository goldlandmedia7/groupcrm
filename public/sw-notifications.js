// Loaded into the generated service worker (vite.config.ts, workbox.importScripts).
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
