import { describe, expect, it } from "vitest";
import { createProjectPayload } from "./projectPayload";

describe("createProjectPayload", () => {
  it("omits the optional engineer foreign key when no assignee is resolved", () => {
    const payload = createProjectPayload({
      name: "Office fit-out",
      tenantId: 1,
      stageId: "new_project",
      contractValue: 0,
      targetDate: "2027-01-15",
      siteLocation: "",
      scopeSummary: "",
      now: new Date("2026-12-11T09:00:00.000Z"),
      referenceNumber: 123,
    });

    expect(payload).not.toHaveProperty("engineer_id");
    expect(payload).toMatchObject({
      reference_no: "GL-PRJ-2026-123",
      tenant_id: 1,
      site_location: "Dubai, UAE",
      scope_summary: "Project delivery and authority approvals.",
    });
  });

  it("keeps a valid engineer ID and the selected tenant", () => {
    const payload = createProjectPayload({
      name: "  HVAC upgrade ",
      tenantId: 2,
      stageId: "new_project",
      contractValue: 1500,
      targetDate: "2027-02-01",
      siteLocation: "Dubai",
      scopeSummary: "MEP",
      engineerId: 42,
      now: new Date("2026-12-11T09:00:00.000Z"),
      referenceNumber: 456,
    });

    expect(payload).toMatchObject({
      name: "HVAC upgrade",
      reference_no: "AT-PRJ-2026-456",
      tenant_id: 2,
      engineer_id: 42,
      contract_value: 1500,
    });
  });
});
