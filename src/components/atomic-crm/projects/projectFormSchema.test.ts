import { describe, expect, it } from "vitest";
import { projectFormSchema } from "./projectFormSchema";

const validProject = {
  name: "Office fit-out",
  tenantId: 1,
  stageId: "new_project",
  contractValue: "",
  targetDate: "2027-01-15",
  siteLocation: "",
  scopeSummary: "",
};

describe("projectFormSchema", () => {
  it("normalizes valid values and treats an empty contract value as zero", () => {
    expect(
      projectFormSchema.parse({ ...validProject, name: "  Office fit-out " }),
    ).toMatchObject({
      name: "Office fit-out",
      contractValue: 0,
    });
  });

  it.each([
    [{ ...validProject, name: "  " }, "name"],
    [{ ...validProject, contractValue: "-1" }, "contractValue"],
    [{ ...validProject, targetDate: "2027-02-30" }, "targetDate"],
    [{ ...validProject, tenantId: 4 }, "tenantId"],
  ])("rejects invalid project input at %s", (values, field) => {
    const result = projectFormSchema.safeParse(values);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === field)).toBe(
        true,
      );
    }
  });
});
