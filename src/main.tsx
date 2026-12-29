import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { ThemeProvider } from "./lib/theme-provider";
import { isNativeApp } from "./lib/appPlatform";

// Development only: remove service workers left by a production preview, which
// would serve stale files. Never in production: removing the worker also deletes
// the device's push subscription, so alerts for a closed app silently stop.
if (import.meta.env.DEV && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) =>
      Promise.all(registrations.map((r) => r.unregister())),
    )
    .catch(() => undefined);
}

if (isNativeApp()) {
  void import("./lib/nativeBackButton").then((m) => m.handleNativeBack());
}

// Automatically reload when a lazy-loaded chunk 404s after a new deployment
window.addEventListener("vite:preloadError", (event) => {
  const key = "vite-preload-reloaded";
  // An installed app can stay open across several deployments, so allow one
  // reload a minute rather than one per session; never a reload loop.
  if (Date.now() - Number(sessionStorage.getItem(key)) > 60_000) {
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  }
});

// Default tenant branding - placeholders until client supplies brand assets
// These will be overridden per-tenant via the ThemeProvider branding prop
const defaultBranding = {
  primary: "#1d4ed8", // Blue-600 as placeholder
  accent: "#64748b", // Gray-500 as placeholder
  logo: undefined, // Will be set per-tenant
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider branding={defaultBranding} density="default">
      <App />
    </ThemeProvider>
  </StrictMode>,
);
