/**
 * The colour of the phone's status bar and the browser's toolbar for each
 * theme. They match the boot splash and the app background, so an installed
 * app does not flash white on a dark screen. index.html and
 * public/manifest.json repeat these values: keep them in step.
 */
export const THEME_BAR_COLORS = {
  light: "#fafaf7",
  dark: "#0b0f0d",
} as const;

/** Points every theme-color tag at the theme the app is showing. */
export const applyThemeColor = (mode: keyof typeof THEME_BAR_COLORS): void => {
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute("content", THEME_BAR_COLORS[mode]));
};
