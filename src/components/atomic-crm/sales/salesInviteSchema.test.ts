import { describe, expect, it } from "vitest";
import { salesInviteSchema, validateSalesInvite } from "./salesInviteSchema";

const validInvite = {
  first_name: "Sam",
  last_name: "Engineer",
  email: " SAM@EXAMPLE.COM ",
  administrator: false,
  disabled: false,
  role_key: "sales",
  tenant_id: 1,
};

describe("salesInviteSchema", () => {
  it("normalizes the email and validates the selected role and tenant", () => {
    expect(salesInviteSchema.parse(validInvite)).toMatchObject({
      email: "sam@example.com",
      role_key: "sales",
      tenant_id: 1,
    });
  });

  it("returns field errors for invalid email and tenant selections", () => {
    const errors = validateSalesInvite({
      ...validInvite,
      email: "not-an-email",
      tenant_id: 8,
    });

    expect(errors.email).toBe("Enter a valid email address");
    expect(errors.tenant_id).toBeDefined();
  });
});
