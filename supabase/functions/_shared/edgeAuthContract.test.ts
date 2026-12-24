import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FUNCTIONS_DIR = path.resolve(__dirname, "..");

const AUTHENTICATED_EDGE_FUNCTIONS = [
  "drive-proxy",
  "email-send",
  "sms-send",
  "mfa-setup",
  "meeting-start",
  "meeting-token",
  "meeting-guest-admit",
  "meeting-invite",
  "meeting-member-request",
  "meeting-detail",
  "meeting-scheduler",
  "whatsapp",
  "users",
  "user-access",
  "merge_contacts",
  "update_password",
  "file-download",
];

describe("Edge Function Authentication & Authorization Security Contracts", () => {
  it.each(AUTHENTICATED_EDGE_FUNCTIONS)(
    "%s enforces UserMiddleware JWT verification and does not trust spoofable X-User-Id headers",
    (fnName) => {
      const filePath = path.join(FUNCTIONS_DIR, fnName, "index.ts");
      const content = fs.readFileSync(filePath, "utf8");

      expect(content).toContain("UserMiddleware");
      expect(content).not.toMatch(/headers\.get\(\s*["']X-User-Id["']\s*\)/i);
      expect(content).not.toMatch(
        /searchParams\.get\(\s*["']user_id["']\s*\)/i,
      );
    },
  );

  it.each(AUTHENTICATED_EDGE_FUNCTIONS)(
    "%s takes the signed-in user from the second UserMiddleware argument",
    (fnName) => {
      const filePath = path.join(FUNCTIONS_DIR, fnName, "index.ts");
      const content = fs.readFileSync(filePath, "utf8");

      // UserMiddleware calls next(req, user). A one-parameter callback
      // receives the Request as its "user", so every lookup by user.id
      // fails (user-access answered every action with a 500 this way).
      const callbacks = [
        ...content.matchAll(
          /UserMiddleware\(\s*\w+\s*,\s*async\s*\(([^)]*)\)/g,
        ),
      ].map((match) => match[1].split(",").filter((p) => p.trim()).length);
      for (const parameterCount of callbacks) {
        expect(parameterCount).toBe(2);
      }
    },
  );

  it("whatsapp-webhook verifies X-Hub-Signature-256 HMAC-SHA256 on POST payloads", () => {
    const filePath = path.join(FUNCTIONS_DIR, "whatsapp-webhook", "index.ts");
    const content = fs.readFileSync(filePath, "utf8");

    expect(content).toContain("x-hub-signature-256");
    expect(content).toContain("crypto.subtle.importKey");
    expect(content).toContain("crypto.subtle.sign");
    expect(content).toContain("WHATSAPP_APP_SECRET");
  });

  it("meeting-guest-request resolves meetings by join code only and answers with a uniform 404", () => {
    const filePath = path.join(
      FUNCTIONS_DIR,
      "meeting-guest-request",
      "index.ts",
    );
    const content = fs.readFileSync(filePath, "utf8");

    // The guest capability is the DB-generated participant UUID, never a
    // client-side random value, and sequential meeting ids are not accepted.
    expect(content).not.toContain("Math.random()");
    expect(content).toMatch(/loadMeeting\(\s*supabaseAdmin,\s*"join_code"/);
    expect(content).not.toContain("body.meeting_id");
    expect(content).toMatch(
      /jsonResponse\(req, 404, \{ message: UNAVAILABLE \}\)/,
    );
  });

  it("meeting-token signs Jitsi tokens with HS256 JWT instead of Math.random()", () => {
    const filePath = path.join(FUNCTIONS_DIR, "meeting-token", "index.ts");
    const content = fs.readFileSync(filePath, "utf8");

    expect(content).toMatch(/SignJWT|mintLiveKitJwt/);
    expect(content).not.toContain("Math.random()");
  });
});
