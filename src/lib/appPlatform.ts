import { Capacitor } from "@capacitor/core";

/** True inside the installed Android / iPhone app, false in any browser. */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

/**
 * The website address for links that leave this device (guest meeting links,
 * password resets). Inside the app the page's own address is the phone itself.
 */
export const publicSiteUrl = (): string =>
  isNativeApp()
    ? import.meta.env.VITE_PUBLIC_SITE_URL
    : window.location.origin;
