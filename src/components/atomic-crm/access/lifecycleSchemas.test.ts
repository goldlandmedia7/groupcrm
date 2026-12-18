import { describe, expect, it } from "vitest";
import {
  accessRequestSchema,
  isReviewDue,
  membershipState,
  offboardSchema,
  requestDecisionSchema,
  temporaryAccessSchema,
} from "./lifecycleSchemas";

const NOW = new Date("2026-12-18T08:00:00Z");
const firstIssue = (result: {
  success: boolean;
  error?: { issues: Array<{ message: string }> };
}) => result.error?.issues[0]?.message;

describe("temporary access", () => {
  it("sends null for permanent access", () => {
    expect(
      temporaryAccessSchema(NOW).parse({ isTemporary: false, endDate: "" }),
    ).toBeNull();
  });

  it("ends temporary access at the end of the chosen Gulf day", () => {
    expect(
      temporaryAccessSchema(NOW).parse({
        isTemporary: true,
        endDate: "2027-01-10",
      }),
    ).toBe("2027-01-10T23:59:59+04:00");
  });

  it("asks for an end date, refuses past dates and more than 180 days", () => {
    const check = (endDate: string) =>
      firstIssue(
        temporaryAccessSchema(NOW).safeParse({ isTemporary: true, endDate }),
      );
    expect(check("")).toBe("Choose when the temporary access ends");
    expect(check("2026-12-17")).toBe("The end date must be in the future");
    expect(check("2027-07-01")).toBe(
      "Temporary access can last at most 180 days",
    );
  });
});

describe("offboarding", () => {
  it("needs a handover person, a reason and the typed name", () => {
    const result = offboardSchema("Omar Saeed").safeParse({
      handoverTo: "",
      reason: "bye",
      confirmName: "omar",
    });
    expect(result.error?.issues.map((i) => i.message)).toEqual([
      "Choose who takes over the work",
      "Give a reason (at least 5 characters)",
      "Type Omar Saeed to confirm",
    ]);
  });

  it("accepts the name in any letter case", () => {
    expect(
      offboardSchema("Omar Saeed").safeParse({
        handoverTo: "00000000-0000-4000-8000-000000000009",
        reason: "Resigned, last day today",
        confirmName: " omar saeed ",
      }).success,
    ).toBe(true);
  });
});

describe("access requests", () => {
  it("needs a company, a permission and a reason", () => {
    const result = accessRequestSchema(NOW).safeParse({
      tenantId: "",
      permissionKey: "",
      reason: "",
      until: "",
    });
    expect(result.error?.issues.map((i) => i.path[0])).toEqual([
      "tenantId",
      "permissionKey",
      "reason",
    ]);
  });

  it("declining needs a note, approving does not", () => {
    expect(
      firstIssue(
        requestDecisionSchema(NOW).safeParse({
          approve: false,
          note: " ",
          until: "",
        }),
      ),
    ).toBe("Explain why the request is declined");
    expect(
      requestDecisionSchema(NOW).parse({ approve: true, note: "", until: "" })
        .until,
    ).toBeNull();
  });
});

describe("membership state and reviews", () => {
  it("labels ended, temporary, ending soon and future memberships", () => {
    expect(membershipState({ status: "ended" }, NOW).kind).toBe("ended");
    expect(
      membershipState(
        { status: "active", effective_to: "2026-12-18T07:00:00Z" },
        NOW,
      ).kind,
    ).toBe("ended");
    expect(
      membershipState(
        { status: "active", effective_to: "2026-12-21T19:59:59Z" },
        NOW,
      ),
    ).toMatchObject({ kind: "temporary", endsSoon: true });
    expect(
      membershipState(
        { status: "active", effective_to: "2027-02-01T19:59:59Z" },
        NOW,
      ),
    ).toMatchObject({ kind: "temporary", endsSoon: false });
    expect(
      membershipState(
        { status: "active", effective_from: "2026-12-20T00:00:00Z" },
        NOW,
      ).kind,
    ).toBe("scheduled");
    expect(membershipState({ status: "active" }, NOW).kind).toBe("active");
  });

  it("marks a review due when never done or older than 90 days", () => {
    expect(isReviewDue(null, NOW)).toBe(true);
    expect(isReviewDue("2026-09-01T00:00:00Z", NOW)).toBe(true);
    expect(isReviewDue("2026-11-01T00:00:00Z", NOW)).toBe(false);
  });
});
