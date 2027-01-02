import { CoreAdminContext, memoryStore } from "ra-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { THEME_BAR_COLORS } from "./theme-color";
import { ThemeProvider } from "./theme-provider";

const barColors = () =>
  Array.from(
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
  ).map((meta) => meta.content);

describe("status bar colour", () => {
  beforeEach(() => {
    // index.html carries one tag per system theme; start both on white.
    for (const media of ["light", "dark"]) {
      const meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.media = `(prefers-color-scheme: ${media})`;
      meta.content = "#ffffff";
      document.head.append(meta);
    }
  });

  afterEach(() => {
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.remove());
  });

  it("follows the theme chosen in Connect, whatever the phone's theme", async () => {
    await render(
      <CoreAdminContext store={memoryStore({ theme: "dark" })}>
        <ThemeProvider>
          <p>app</p>
        </ThemeProvider>
      </CoreAdminContext>,
    );

    expect(barColors()).toEqual([THEME_BAR_COLORS.dark, THEME_BAR_COLORS.dark]);
  });

  it("uses the light colour for the light theme", async () => {
    await render(
      <CoreAdminContext store={memoryStore({ theme: "light" })}>
        <ThemeProvider>
          <p>app</p>
        </ThemeProvider>
      </CoreAdminContext>,
    );

    expect(barColors()).toEqual([
      THEME_BAR_COLORS.light,
      THEME_BAR_COLORS.light,
    ]);
  });
});
