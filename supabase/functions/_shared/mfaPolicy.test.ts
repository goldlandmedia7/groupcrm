import { describe, expect, it } from "vitest";
import { isMfaSatisfied, readTokenAal } from "./mfaPolicy";

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const tokenWith = (claims: Record<string, unknown>) =>
  `${encode({ alg: "HS256" })}.${encode(claims)}.signature`;

describe("readTokenAal", () => {
  it("reads aal2 from a verified session token", () => {
    expect(readTokenAal(tokenWith({ sub: "u", aal: "aal2" }))).toBe("aal2");
  });

  it("reads aal1 from a password-only session token", () => {
    expect(readTokenAal(tokenWith({ sub: "u", aal: "aal1" }))).toBe("aal1");
  });

  it("returns null when the token has no aal claim", () => {
    expect(readTokenAal(tokenWith({ sub: "u" }))).toBeNull();
  });

  it("returns null for a malformed token instead of throwing", () => {
    expect(readTokenAal("not-a-token")).toBeNull();
    expect(readTokenAal("a.%%%.c")).toBeNull();
  });
});

describe("isMfaSatisfied", () => {
  it("lets people who do not need two-step login through at aal1", () => {
    expect(isMfaSatisfied(false, "aal1")).toBe(true);
  });

  it("refuses an admin session that has not passed the second step", () => {
    expect(isMfaSatisfied(true, "aal1")).toBe(false);
    expect(isMfaSatisfied(true, null)).toBe(false);
  });

  it("accepts an admin session that has passed the second step", () => {
    expect(isMfaSatisfied(true, "aal2")).toBe(true);
  });
});
