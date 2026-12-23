import { describe, expect, it } from "vitest";

// People should only ever see "Connect CRM Meeting", never the name of the
// video provider. Scan on-screen text: string literals and JSX text.
const sources = import.meta.glob<string>("/src/**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

const STRING_LITERAL =
  /(["'`])(?:(?!\1)[^\\\n]|\\.)*livekit(?:(?!\1)[^\\\n]|\\.)*\1/gi;
const JSX_TEXT = />[^<>{}]*livekit[^<>{}]*</gi;
const ALLOWED =
  /^["'`](LiveKitConfigError["'`]$|@livekit\/|\.\/livekit|(?:\.\.\/)+meetings\/livekit|@\/components\/atomic-crm\/meetings\/livekit|livekit-client)/i;

describe("meeting wording", () => {
  it("never shows the video provider's name on screen", () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => !/\.test\.tsx?$/.test(path))
      .flatMap(([path, code]) => {
        const text = code.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
        const literals = (text.match(STRING_LITERAL) ?? []).filter(
          (literal) => !ALLOWED.test(literal),
        );
        const jsx = text.match(JSX_TEXT) ?? [];
        return [...literals, ...jsx].map((hit) => `${path}: ${hit}`);
      });

    expect(offenders).toEqual([]);
  });
});
