import { describe, expect, it } from "vitest";
import {
  configuredVerifyJwt,
  pendingMigrations,
  planFunctionDeploys,
} from "./deployPlan";

const CONFIG = `
[functions.public-hook]
verify_jwt = false

[functions.no-setting]
# comment only

[functions.signed-in]
verify_jwt = true

[auth]
enabled = true
`;

describe("configuredVerifyJwt", () => {
  it("reads each function's own setting and defaults to sign-in required", () => {
    expect(configuredVerifyJwt(CONFIG, "public-hook")).toBe(false);
    expect(configuredVerifyJwt(CONFIG, "signed-in")).toBe(true);
    expect(configuredVerifyJwt(CONFIG, "missing")).toBe(true);
  });

  it("does not borrow the next function's setting", () => {
    const config = "[functions.a]\n\n[functions.b]\nverify_jwt = false\n";
    expect(configuredVerifyJwt(config, "a")).toBe(true);
  });
});

describe("planFunctionDeploys", () => {
  it("updates only functions already live on the project", () => {
    const plan = planFunctionDeploys(
      [
        { slug: "public-hook", verify_jwt: false },
        { slug: "retired", verify_jwt: true },
      ],
      ["public-hook", "unfinished-stub"],
      CONFIG,
    );

    expect(plan.deploy).toEqual(["public-hook"]);
    expect(plan.notLive).toEqual(["unfinished-stub"]);
    expect(plan.liveWithoutSource).toEqual(["retired"]);
    expect(plan.mismatches).toEqual([]);
  });

  it("refuses to flip a live function's sign-in requirement", () => {
    const plan = planFunctionDeploys(
      [{ slug: "public-hook", verify_jwt: true }],
      ["public-hook"],
      CONFIG,
    );

    expect(plan.mismatches).toEqual([
      { slug: "public-hook", live: true, config: false },
    ]);
  });
});

describe("pendingMigrations", () => {
  it("lists each migration the dry run would apply once", () => {
    const output = [
      "Would push these migrations:",
      " • 20261221120000_meeting_reminders.sql",
      " • 20261222090000_next-change.sql",
      "Finished supabase db push. 20261221120000_meeting_reminders.sql",
    ].join("\n");

    expect(pendingMigrations(output)).toEqual([
      "20261221120000_meeting_reminders.sql",
      "20261222090000_next-change.sql",
    ]);
  });

  it("reports nothing when the database is up to date", () => {
    expect(pendingMigrations("Remote database is up to date.")).toEqual([]);
  });
});
