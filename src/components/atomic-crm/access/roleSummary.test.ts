import { describe, expect, it } from "vitest";

import {
  describeModuleAccess,
  displayName,
  grantsAdminPowers,
  summarizeGrants,
} from "./roleSummary";

const grant = (
  permission_key: string,
  data_scope = "tenant",
  allowed = true,
) => ({
  permission_key,
  data_scope,
  allowed,
});

describe("summarizeGrants", () => {
  it("turns a sales role into one plain line per module", () => {
    const summary = summarizeGrants([
      grant("contacts.list", "own"),
      grant("contacts.show", "own"),
      grant("contacts.create", "own"),
      grant("contacts.edit", "own"),
      grant("deals.list", "own"),
    ]);

    expect(
      summary.map((m) => `${m.label}: ${describeModuleAccess(m)}`),
    ).toEqual([
      "Contacts: view, add, edit · Own records",
      "Deals: view · Own records",
    ]);
  });

  it("calls a module full access when every action, or manage, is granted", () => {
    const [users] = summarizeGrants([grant("users.manage")]);
    const [tasks] = summarizeGrants(
      ["list", "create", "edit", "delete"].map((a) =>
        grant(`tasks.${a}`, "team"),
      ),
    );

    expect(describeModuleAccess(users)).toBe("Full access · Whole company");
    expect(describeModuleAccess(tasks)).toBe("Full access · Own + team");
  });

  it("ignores denied grants and reports the broadest scope", () => {
    const [deals] = summarizeGrants([
      grant("deals.list", "own"),
      grant("deals.export", "group"),
      grant("deals.delete", "group", false),
    ]);

    expect(deals.verbs).toEqual(["view", "export"]);
    expect(deals.scope).toBe("group");
  });

  it("returns nothing for a role with no allowed grants", () => {
    expect(summarizeGrants([grant("finance.list", "tenant", false)])).toEqual(
      [],
    );
  });
});

describe("grantsAdminPowers", () => {
  it("flags roles that can manage users or roles", () => {
    expect(grantsAdminPowers([grant("users.manage")])).toBe(true);
    expect(grantsAdminPowers([grant("roles.edit")])).toBe(true);
  });

  it("does not flag read-only access to the user list", () => {
    expect(
      grantsAdminPowers([grant("users.list"), grant("contacts.edit")]),
    ).toBe(false);
    expect(grantsAdminPowers([grant("users.manage", "tenant", false)])).toBe(
      false,
    );
  });
});

describe("displayName", () => {
  it("shows the email for profiles created without a name", () => {
    expect(
      displayName({
        first_name: "Pending",
        last_name: "Pending",
        email: "a@b.c",
      }),
    ).toBe("a@b.c");
  });

  it("shows a single-word name without a trailing space", () => {
    expect(
      displayName({ first_name: "Qalyncs", last_name: "", email: "x" }),
    ).toBe("Qalyncs");
  });
});
