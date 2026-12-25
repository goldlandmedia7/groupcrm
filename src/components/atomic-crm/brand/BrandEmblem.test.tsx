import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import indexHtml from "../../../../index.html?raw";
import { BrandEmblem, EMBLEM_PATHS } from "./BrandEmblem";
import { BrandLoader } from "./BrandLoader";

const pathData = (markup: string): string[] =>
  [...markup.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]).sort();

describe("BrandEmblem", () => {
  it("draws the same emblem as the first-paint splash in index.html", async () => {
    const screen = await render(<BrandEmblem withDots />);

    const app = pathData(screen.container.innerHTML);
    expect(app).toEqual(Object.values(EMBLEM_PATHS).sort());
    expect(pathData(indexHtml)).toEqual(app);
    expect(indexHtml).toContain('href="/brand-emblem.css"');
  });

  it("names the platform and the three companies", async () => {
    const screen = await render(<BrandEmblem />);

    for (const text of ["CRM PLATFORM", "CASAVERA", "GOLDLAND", "TECH"]) {
      await expect.element(screen.getByText(text)).toBeInTheDocument();
    }
    // Decorative: screen readers hear the loader's status text instead.
    expect(
      screen.container.querySelector(".emblem")?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("is what the full-screen loader shows, still announced as loading", async () => {
    const screen = await render(<BrandLoader fullScreen />);

    await expect
      .element(screen.getByRole("status").getByText("Loading"))
      .toBeInTheDocument();
    expect(screen.container.querySelector(".emblem")).not.toBeNull();
  });
});
