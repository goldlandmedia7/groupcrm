import { describe, expect, it } from "vitest";
import { authRedirectUrl } from "./cors";

const from = (origin?: string) =>
  new Request("https://example.supabase.co/functions/v1/user-access", {
    method: "POST",
    headers: origin ? { origin } : {},
  });

describe("authRedirectUrl", () => {
  it("opens setup links on the CRM site the admin is using", () => {
    expect(
      authRedirectUrl(from("https://qaconnect.goldlandcontracting.ae")),
    ).toBe("https://qaconnect.goldlandcontracting.ae/auth-callback.html");
    expect(authRedirectUrl(from("http://localhost:5173"))).toBe(
      "http://localhost:5173/auth-callback.html",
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
