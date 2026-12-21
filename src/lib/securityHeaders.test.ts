import { describe, expect, it } from "vitest";

// The hosting headers live in vercel.json. Meetings need the camera,
// microphone and screen sharing, so a copied "camera=()" policy would
// silently break every call.
const raw = Object.values(
  import.meta.glob<string>("/vercel.json", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
)[0];

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

const headerValue = (key: string): string | undefined =>
  (JSON.parse(raw) as VercelConfig).headers
    .find((rule) => rule.source === "/(.*)")
    ?.headers.find((header) => header.key === key)?.value;

describe("hosting security headers", () => {
  it("keeps camera, microphone and screen sharing available to meetings", () => {
    const policy = headerValue("Permissions-Policy") ?? "";
    for (const feature of ["camera", "microphone", "display-capture"]) {
      expect(policy).toContain(`${feature}=(self)`);
    }
  });

  it("stops other sites from framing the CRM", () => {
    expect(headerValue("X-Frame-Options")).toBe("DENY");
    expect(headerValue("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'",
    );
  });

  it("forces HTTPS and blocks content sniffing", () => {
    expect(headerValue("Strict-Transport-Security")).toMatch(
      /max-age=63072000/,
    );
    expect(headerValue("X-Content-Type-Options")).toBe("nosniff");
  });
});
