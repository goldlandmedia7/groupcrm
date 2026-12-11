import { describe, expect, it } from "vitest";
import {
  canAccess,
  getAuthUserId,
  resolveRoleFamily,
  toCrmIdentity,
} from "./canAccess";

describe("Group CRM RBAC Matrix (canAccess & resolveRoleFamily)", () => {
  it("preserves the auth UUID separately from the sales profile ID", () => {
    const identity = toCrmIdentity({
      id: 1,
      user_id: "bd71d520-2aa7-438a-9128-7b123e15b362",
      first_name: "Asjad",
      last_name: "Zaki",
    });

    expect(identity.id).toBe(1);
    expect(identity.user_id).toBe("bd71d520-2aa7-438a-9128-7b123e15b362");
  });

  it("never treats a numeric sales profile ID as an auth UUID", () => {
    expect(getAuthUserId({ id: 1 })).toBeUndefined();
    expect(
      getAuthUserId({
        id: 1,
        user_id: "bd71d520-2aa7-438a-9128-7b123e15b362",
      }),
    ).toBe("bd71d520-2aa7-438a-9128-7b123e15b362");
    expect(getAuthUserId({ id: "bd71d520-2aa7-438a-9128-7b123e15b362" })).toBe(
      "bd71d520-2aa7-438a-9128-7b123e15b362",
    );
  });

  it("resolves administrators and managing directors to full access", () => {
    expect(
      resolveRoleFamily({
        administrator: true,
        role_name: "Managing Director",
      }),
    ).toBe("admin");
    expect(
      resolveRoleFamily({ administrator: false, role_name: "General Manager" }),
    ).toBe("manager_full");
    expect(canAccess("admin", { action: "list", resource: "sales" })).toBe(
      true,
    );
    expect(
      canAccess("manager_full", { action: "list", resource: "invoices" }),
    ).toBe(true);
  });

  it("restricts accountant from user/system administration while allowing invoices and quotes", () => {
    const role = resolveRoleFamily({
      administrator: false,
      role_name: "Chief Accountant",
      department: "Finance & Accounts",
    });
    expect(role).toBe("accountant");
    expect(canAccess(role, { action: "list", resource: "invoices" })).toBe(
      true,
    );
    expect(canAccess(role, { action: "list", resource: "quotes" })).toBe(true);
    expect(canAccess(role, { action: "list", resource: "sales" })).toBe(false);
    expect(canAccess(role, { action: "edit", resource: "configuration" })).toBe(
      false,
    );
  });

  it("restricts site/MEP engineers, designers, and approvals from quotes, invoices, leads, and admin", () => {
    const engRole = resolveRoleFamily({
      administrator: false,
      role_name: "Lead MEP Engineer",
      department: "MEP Technical Services",
    });
    const designRole = resolveRoleFamily({
      administrator: false,
      role_name: "Interior Designer",
      department: "Commercial & Luxury Fit-out",
    });
    const approvalRole = resolveRoleFamily({
      administrator: false,
      role_name: "Approvals Specialist",
      department: "Authority Approvals & Permitting",
    });

    expect(engRole).toBe("engineer_site");
    expect(designRole).toBe("designer");
    expect(approvalRole).toBe("approvals");

    for (const r of [engRole, designRole, approvalRole]) {
      expect(canAccess(r, { action: "list", resource: "projects" })).toBe(true);
      expect(canAccess(r, { action: "list", resource: "portals" })).toBe(true);
      expect(canAccess(r, { action: "list", resource: "tasks" })).toBe(true);
      expect(canAccess(r, { action: "list", resource: "invoices" })).toBe(
        false,
      );
      expect(canAccess(r, { action: "list", resource: "quotes" })).toBe(false);
      expect(canAccess(r, { action: "list", resource: "deals" })).toBe(false);
      expect(canAccess(r, { action: "list", resource: "sales" })).toBe(false);
    }
  });

  it("restricts sales from invoices and admin while allowing leads and quotes", () => {
    const salesRole = resolveRoleFamily({
      administrator: false,
      role_name: "Fit-out Sales Manager",
      department: "Fit-out Sales",
    });
    expect(salesRole).toBe("sales");
    expect(canAccess(salesRole, { action: "list", resource: "deals" })).toBe(
      true,
    );
    expect(canAccess(salesRole, { action: "list", resource: "quotes" })).toBe(
      true,
    );
    expect(canAccess(salesRole, { action: "list", resource: "invoices" })).toBe(
      false,
    );
    expect(canAccess(salesRole, { action: "list", resource: "sales" })).toBe(
      false,
    );
  });

  it("restricts lead_gen from quotes, invoices, performance, portals, and admin", () => {
    const lgRole = resolveRoleFamily({
      administrator: false,
      role_name: "Lead Generation Specialist",
      department: "Sales & Inbound Leads",
    });
    expect(lgRole).toBe("lead_gen");
    expect(canAccess(lgRole, { action: "list", resource: "deals" })).toBe(true);
    expect(canAccess(lgRole, { action: "list", resource: "quotes" })).toBe(
      false,
    );
    expect(canAccess(lgRole, { action: "list", resource: "invoices" })).toBe(
      false,
    );
    expect(canAccess(lgRole, { action: "list", resource: "portals" })).toBe(
      false,
    );
  });

  it("enforces least-privilege default-deny for unknown or fallback user roles", () => {
    expect(canAccess("user", { action: "list", resource: "my-day" })).toBe(
      true,
    );
    expect(canAccess("user", { action: "list", resource: "tasks" })).toBe(true);
    expect(canAccess("user", { action: "list", resource: "invoices" })).toBe(
      false,
    );
    expect(canAccess("user", { action: "list", resource: "quotes" })).toBe(
      false,
    );
    expect(canAccess("user", { action: "list", resource: "sales" })).toBe(
      false,
    );
    expect(
      canAccess("unknown_role", { action: "list", resource: "configuration" }),
    ).toBe(false);
  });
});
