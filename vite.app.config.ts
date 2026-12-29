import { defineConfig, loadEnv, mergeConfig, type PluginOption } from "vite";
import webConfig from "./vite.config.ts";

/** The website that links sent from the app open, per build mode. */
const SITE_URLS: Record<string, string> = {
  qa: "https://qaconnect.goldlandcontracting.ae",
};

// The files are already on the phone, so the app needs no service worker.
const WEB_ONLY_PLUGINS = /^(vite-plugin-pwa|visualizer)/;

const withoutWebOnly = async (
  plugins: PluginOption[] = [],
): Promise<PluginOption[]> => {
  const resolved = await Promise.all(plugins);
  const flat = await Promise.all(
    resolved.map(async (plugin) =>
      Array.isArray(plugin) ? await withoutWebOnly(plugin) : [plugin],
    ),
  );
  return flat
    .flat()
    .filter(
      (plugin) =>
        plugin && "name" in plugin && !WEB_ONLY_PLUGINS.test(plugin.name),
    );
};

/** Builds the files inside the phone app: `vite build --mode qa`. */
export default defineConfig(async ({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const siteUrl = env.VITE_PUBLIC_SITE_URL || SITE_URLS[mode];
  if (!siteUrl) {
    throw new Error(`Set VITE_PUBLIC_SITE_URL for the "${mode}" app build.`);
  }
  return mergeConfig(
    { ...webConfig, plugins: await withoutWebOnly(webConfig.plugins) },
    {
      define: {
        "import.meta.env.VITE_PUBLIC_SITE_URL": JSON.stringify(siteUrl),
      },
      build: { outDir: "dist-app" },
    },
  );
});
