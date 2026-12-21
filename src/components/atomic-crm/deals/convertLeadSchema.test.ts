import { describe, expect, it } from "vitest";
import { convertLeadSchema } from "./convertLeadSchema";

const TODAY = "2026-12-21";
const valid = {
  contractValue: "120000",
  targetDate: "2027-03-01",
  engineerId: "",
  siteLocation: "Business Bay",
  scope: "",
  advanceAmount: "30000",
  advancePaidOn: "2026-12-20",
  advanceMethod: "bank_transfer",
  advanceReference: "TRX-778",
};

const errorsOf = (values: Record<string, string>) => {
  const result = convertLeadSchema(TODAY).safeParse(values);
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map((issue) => [issue.path[0], issue.message]),
      );
};

describe("convertLeadSchema", () => {
  it("accepts a lead with an advance payment", () => {
    expect(errorsOf(valid)).toEqual({});
  });

  it("requires an advance above zero", () => {
    expect(errorsOf({ ...valid, advanceAmount: "0" }).advanceAmount).toBe(
      "Advance received must be more than 0",
    );
  });

  it("refuses an advance dated in the future or above the contract value", () => {
    expect(
      errorsOf({ ...valid, advancePaidOn: "2026-12-22" }).advancePaidOn,
    ).toBe("The advance payment date cannot be in the future");
    expect(errorsOf({ ...valid, advanceAmount: "130000" }).advanceAmount).toBe(
      "The advance cannot be more than the contract value",
    );
  });

  it("needs a reference except for cash", () => {
    expect(errorsOf({ ...valid, advanceReference: "" }).advanceReference).toBe(
      "Enter the transfer, cheque or card reference",
    );
    expect(
      errorsOf({ ...valid, advanceMethod: "cash", advanceReference: "" }),
    ).toEqual({});
  });
});
