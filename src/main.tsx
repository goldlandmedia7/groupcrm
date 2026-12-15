import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { ThemeProvider } from "./lib/theme-provider";

// Automatically reload once when a lazy-loaded chunk 404s after a new deployment
window.addEventListener("vite:preloadError", (event) => {
  const key = "vite-preload-reloaded";
  if (!sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, "1");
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
