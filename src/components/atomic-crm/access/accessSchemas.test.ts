import { describe, expect, it } from "vitest";
import {
  accessRoleSchema,
  inviteUserAccessSchema,
  userAccessAssignmentSchema,
  userAccessOverrideSchema,
} from "./accessSchemas";

describe("user access input contracts", () => {
  it("normalizes invite email and requires at least one distinct company", () => {
    expect(
      inviteUserAccessSchema.parse({
        first_name: " Sam ",
        last_name: "Engineer",
        email: " SAM@EXAMPLE.COM ",
        access_role_id: 4,
        tenant_ids: [1, 2],
      }),
    ).toMatchObject({
      first_name: "Sam",
      email: "sam@example.com",
      access_role_id: 4,
      tenant_ids: [1, 2],
    });

    expect(
      inviteUserAccessSchema.safeParse({
        first_name: "Sam",
        last_name: "Engineer",
        email: "sam@example.com",
        access_role_id: 4,
        tenant_ids: [1, 1],
      }).success,
    ).toBe(false);
  });

  it("requires a reason for a scoped, expiring access override", () => {
    const valid = userAccessOverrideSchema.parse({
      user_id: "a56b2823-1b15-4e0c-9503-112485105237",
      tenant_id: 1,
      permission_key: "my-day.view",
      effect: "allow",
      data_scope: "tenant",
      reason: "Temporary reporting responsibility",
      expires_at: "2027-01-01T00:00:00.000Z",
    });
    expect(valid.permission_key).toBe("my-day.view");
    expect(
      userAccessOverrideSchema.safeParse({ ...valid, reason: " " }).success,
    ).toBe(false);
  });

  it("validates the role matrix and retains the view action used by CRM routes", () => {
    const role = accessRoleSchema.parse({
      role_key: "delivery_team",
      label: "Delivery Team",
      description: "Project and meeting access",
      tenant_id: 2,
      permissions: [
        { permission_key: "my-day.view", allowed: true, data_scope: "tenant" },
      ],
    });
    expect(role.permissions[0].permission_key).toBe("my-day.view");
    expect(
      accessRoleSchema.safeParse({
        ...role,
        permissions: [
          {
            permission_key: "my-day.view",
            allowed: "yes",
            data_scope: "world",
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      accessRoleSchema.safeParse({
        ...role,
        permissions: [
          { permission_key: "projects.list", allowed: true, data_scope: "own" },
        ],
      }).success,
    ).toBe(true);
    expect(
      accessRoleSchema.safeParse({
        ...role,
        permissions: [
          {
            permission_key: "quotations.list",
            allowed: true,
            data_scope: "team",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate company memberships and unassigned defaults", () => {
    const assignment = {
      user_id: "a56b2823-1b15-4e0c-9503-112485105237",
      access_role_id: 4,
      tenant_ids: [1, 2],
      default_tenant_id: 1,
    };
    expect(userAccessAssignmentSchema.parse(assignment).tenant_ids).toEqual([
      1, 2,
    ]);
    expect(
      userAccessAssignmentSchema.safeParse({
        ...assignment,
        tenant_ids: [1, 1],
      }).success,
    ).toBe(false);
    expect(
      userAccessAssignmentSchema.safeParse({
        ...assignment,
        default_tenant_id: 3,
      }).success,
    ).toBe(false);
  });
});
