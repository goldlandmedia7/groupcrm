import type { Factor } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { mfaStep, totpCodeSchema, type MfaStatus } from "./mfaApi";
import { describeBrowser } from "./trustedDevice";

const factor = { id: "f1", factor_type: "totp", status: "verified" } as Factor;
const status = (overrides: Partial<MfaStatus>): MfaStatus => ({
  requiresMfa: false,
  currentLevel: "aal1",
  nextLevel: "aal1",
  verifiedFactors: [],
  trustedDevice: false,
  ...overrides,
});

describe("totpCodeSchema", () => {
  it("accepts six digits and drops spaces typed in the middle", () => {
    expect(totpCodeSchema.parse("123 456")).toBe("123456");
  });

  it("rejects codes that are too short, too long or not digits", () => {
    for (const code of ["12345", "1234567", "12a456", ""]) {
      expect(totpCodeSchema.safeParse(code).success).toBe(false);
    }
  });
});

describe("mfaStep", () => {
  it("lets a session that passed the second step through", () => {
    expect(
      mfaStep(
        status({
          requiresMfa: true,
          currentLevel: "aal2",
          nextLevel: "aal2",
          verifiedFactors: [factor],
        }),
      ),
    ).toBe("none");
  });

  it("asks anyone with an authenticator for a code at sign-in", () => {
    expect(
      mfaStep(status({ nextLevel: "aal2", verifiedFactors: [factor] })),
    ).toBe("verify");
  });

  it("makes an admin without an authenticator set one up", () => {
    expect(mfaStep(status({ requiresMfa: true }))).toBe("setup");
  });

  it("does not stop a user who neither needs nor has two-step login", () => {
    expect(mfaStep(status({}))).toBe("none");
  });
});

describe("mfaStep on a trusted device", () => {
  it("skips the code on a browser trusted in the last 30 days", () => {
    expect(
      mfaStep(
        status({
          requiresMfa: true,
          nextLevel: "aal2",
          verifiedFactors: [factor],
          trustedDevice: true,
        }),
      ),
    ).toBe("none");
  });

  it("asks for the code on any other browser", () => {
    expect(
      mfaStep(
        status({
          requiresMfa: true,
          nextLevel: "aal2",
          verifiedFactors: [factor],
        }),
      ),
    ).toBe("verify");
  });
});

describe("describeBrowser", () => {
  it("names the browser and system for the trusted-device list", () => {
    expect(
      describeBrowser(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome on Windows");
    expect(
      describeBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iPhone");
  });
});
