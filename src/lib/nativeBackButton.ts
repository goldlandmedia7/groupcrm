import { App } from "@capacitor/app";

/**
 * Android's Back button and gesture: one step back, or on the first screen
 * leave the app running in the background (without this, nothing happens).
 */
export const handleNativeBack = () =>
  App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.minimizeApp();
  });
