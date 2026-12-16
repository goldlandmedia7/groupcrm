import { describe, expect, it } from "vitest";
import { loginSchema } from "./loginSchema";

describe("loginSchema", () => {
  it("trims and normalizes a valid email", () => {
    expect(
      loginSchema.parse({ email: "  SAM@EXAMPLE.COM ", password: "secret" }),
    ).toEqual({ email: "sam@example.com", password: "secret" });
  });

  it("rejects malformed email and blank passwords", () => {
    expect(
      loginSchema.safeParse({ email: "not-email", password: "" }).success,
    ).toBe(false);
  });
});
