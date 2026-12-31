import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const createHtmlPlugin = ({
  inject,
}: {
  inject?: { data?: Record<string, string> };
  minify?: boolean;
} = {}): Plugin => ({
  name: "vite-plugin-simple-html",
  transformIndexHtml: {
    order: "pre",
    handler(html: string) {
      let result = html;
      if (inject?.data) {
        for (const [key, value] of Object.entries(inject.data)) {
          result = result.replaceAll(
            new RegExp(`<%=\\s*${key}\\s*%>`, "g"),
            value,
          );
        }
      }
      return result;
    },
  },
});

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    port: 5173,
    host: true,
  },
  plugins: [
    react(),
    tailwindcss(),
    visualizer({
      open: process.env.NODE_ENV !== "CI",
      // Outside dist, so the report is never published with the site.
      filename: "./bundle-stats.html",
    }),
    createHtmlPlugin({
      minify: true,
      inject: {
        data: {
          mainScript: `/src/main.tsx`,
        },
      },
    }),
    VitePWA({
      // A new version waits until the person taps Update (UpdatePrompt.tsx).
      registerType: "prompt",
      workbox: {
        // Lets a tapped notification move an open page to the right screen.
        clientsClaim: true,
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5 MiB
        // Opens the right page when a notification is tapped.
        importScripts: ["sw-notifications.js"],
        // App icons are kept by the phone itself once installed; leaving them
        // out keeps the first offline download small. The install page is for
        // people who do not have the app yet.
        globIgnores: ["**/appIcon/**", "installs/**"],
        // Otherwise a person who has used Connect gets the app instead.
        navigateFallbackDenylist: [/^\/installs/],
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.destination === "document",
            handler: "NetworkFirst",
            options: {
              cacheName: "html-cache",
            },
          },
        ],
      },
      manifest: false, // Use existing manifest.json from public/
    }),
  ],
  define:
    process.env.NODE_ENV === "production" && process.env.VITE_SUPABASE_URL
      ? {
          "import.meta.env.VITE_IS_DEMO": JSON.stringify(
            process.env.VITE_IS_DEMO,
          ),
          "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(
            process.env.VITE_SUPABASE_URL,
          ),
          "import.meta.env.VITE_SB_PUBLISHABLE_KEY": JSON.stringify(
            process.env.VITE_SB_PUBLISHABLE_KEY,
          ),
          "import.meta.env.VITE_INBOUND_EMAIL": JSON.stringify(
            process.env.VITE_INBOUND_EMAIL,
          ),
          "import.meta.env.VITE_ATTACHMENTS_BUCKET": JSON.stringify(
            process.env.VITE_ATTACHMENTS_BUCKET,
          ),
        }
      : undefined,
  base: "./",
  build: {
    rolldownOptions: {
      output: {
        keepNames: true,
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@supabase") || id.includes("supabase"))
            return "vendor-supabase";
          // Only what every page needs. Everything else (video calls, charts,
          // drag and drop, the image cropper...) follows the page that uses it.
          if (
            /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/.test(
              id,
            )
          )
            return "vendor-react";
        },
      },
    },
    sourcemap: process.env.NODE_ENV !== "production",
  },
  resolve: {
    preserveSymlinks: true,
    dedupe: ["react-router", "react-router-dom"],
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
