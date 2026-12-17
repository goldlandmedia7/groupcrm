import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readBearerToken, resolveAuthClientKey } from "./authToken";

const SAMPLE_JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl";

describe("readBearerToken", () => {
  it("rejects a request without an Authorization header", () => {
    expect(readBearerToken(null)).toEqual({
      ok: false,
      message: "Missing authorization header",
    });
  });

  it("rejects a header that is not a Bearer token", () => {
    expect(readBearerToken(`Basic ${SAMPLE_JWT}`).ok).toBe(false);
    expect(readBearerToken("Bearer").ok).toBe(false);
  });

  it("rejects a bearer value that is not a JWT", () => {
    expect(readBearerToken("Bearer not-a-jwt")).toEqual({
      ok: false,
      message: "Invalid authentication token",
    });
  });

  it("accepts a legacy HS256 session token", () => {
    expect(readBearerToken(`Bearer ${SAMPLE_JWT}`)).toEqual({
      ok: true,
      token: SAMPLE_JWT,
    });
  });
});

describe("resolveAuthClientKey", () => {
  const envOf =
    (values: Record<string, string>) =>
    (name: string): string | undefined =>
      values[name];

  it("prefers the publishable key", () => {
    expect(
      resolveAuthClientKey(
        envOf({ SB_PUBLISHABLE_KEY: "pub", SUPABASE_ANON_KEY: "anon" }),
      ),
    ).toBe("pub");
  });

  it("falls back to the anon key", () => {
    expect(resolveAuthClientKey(envOf({ SUPABASE_ANON_KEY: "anon" }))).toBe(
      "anon",
    );
  });

  it("reads the hosted SUPABASE_PUBLISHABLE_KEYS JSON map", () => {
    expect(
      resolveAuthClientKey(
        envOf({ SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_x"}' }),
      ),
    ).toBe("sb_publishable_x");
  });

  it("never uses the service-role key", () => {
    expect(
      resolveAuthClientKey(envOf({ SUPABASE_SERVICE_ROLE_KEY: "service" })),
    ).toBeNull();
  });
});

describe("authentication middleware source contract", () => {
  const source = fs.readFileSync(
    path.resolve(__dirname, "authentication.ts"),
    "utf8",
  );

  it("verifies sessions with the Auth API, not a local JWKS check", () => {
    expect(source).toContain("auth.getUser(bearer.token)");
    expect(source).not.toMatch(/jwtVerify|createRemoteJWKSet/);
  });

  it("does not read the service-role key", () => {
    expect(source).not.toContain("SERVICE_ROLE");
  });
});
