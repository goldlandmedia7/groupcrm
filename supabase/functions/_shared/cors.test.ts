import { describe, expect, it } from "vitest";
import { authRedirectUrl, getCorsHeaders } from "./cors";

const from = (origin?: string) =>
  new Request("https://example.supabase.co/functions/v1/user-access", {
    method: "POST",
    headers: origin ? { origin } : {},
  });

describe("authRedirectUrl", () => {
  it("opens setup links on the CRM site the admin is using", () => {
    expect(
      authRedirectUrl(from("https://qaconnect.goldlandcontracting.ae")),
    ).toBe("https://qaconnect.goldlandcontracting.ae");
    expect(authRedirectUrl(from("http://localhost:5173"))).toBe(
      "http://localhost:5173",
    );
  });

  it("never points links at a site that is not ours", () => {
    for (const origin of [
      "https://evil.example",
      "https://phish.vercel.app",
      "http://qaconnect.goldlandcontracting.ae",
      "https://goldlandcontracting.ae.evil.example",
      "https://x.goldlandcontracting.ae/path",
      "null",
    ]) {
      expect(authRedirectUrl(from(origin))).toBeUndefined();
    }
    expect(authRedirectUrl(from())).toBeUndefined();
  });
});

describe("phone app addresses", () => {
  const appOrigins = ["https://localhost", "capacitor://localhost"];

  it("lets the Android and iPhone apps call the functions", () => {
    for (const origin of appOrigins) {
      expect(getCorsHeaders(from(origin))["Access-Control-Allow-Origin"]).toBe(
        origin,
      );
    }
  });

  it("never emails a link that only opens on the sender's phone", () => {
    for (const origin of appOrigins) {
      expect(authRedirectUrl(from(origin))).toBeUndefined();
    }
  });

  it("still refuses look-alike origins", () => {
    for (const origin of ["https://localhost.evil.example", "null"]) {
      expect(
        getCorsHeaders(from(origin))["Access-Control-Allow-Origin"],
      ).not.toBe(origin);
    }
  });
});
