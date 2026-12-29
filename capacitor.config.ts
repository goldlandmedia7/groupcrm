import type { CapacitorConfig } from "@capacitor/cli";

// The phone app: the same web build inside a native shell. The id is permanent
// once the app has been published in a store.
const config: CapacitorConfig = {
  appId: "ae.goldlandcontracting.connect",
  appName: "Connect",
  webDir: "dist-app",
};

export default config;
