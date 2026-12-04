import { describe, expect, it } from "vitest";
import { PROJECT_STAGES, findProjectStage } from "./projectStages";

describe("Project 8-Stage Pipeline (projectStages)", () => {
  it("defines all 8 canonical UAE project stages in exact workflow order", () => {
    expect(PROJECT_STAGES.map((s) => s.label)).toEqual([
      "New Project",
      "Site Visited",
      "Drawings Prepared",
      "Submitted",
      "Comments Received",
      "Approved",
      "Inspection",
      "Completed",
    ]);
  });

  it("matches stages case-insensitively and maps legacy stage labels cleanly", () => {
    expect(findProjectStage("Approved").id).toBe("approved");
    expect(findProjectStage("approved").order).toBe(6);
    expect(findProjectStage("Inspection").id).toBe("inspection");
    expect(findProjectStage("Inspection Coordination").id).toBe("inspection");
    expect(findProjectStage("Authority Comments").id).toBe("comments_received");
    expect(findProjectStage("Client Material Approval").id).toBe("submitted");
    expect(findProjectStage(undefined).id).toBe("new_project");
  });

  it("marks Approved as authorizing client site work and Inspection as physical site work", () => {
    const approved = findProjectStage("Approved");
    const inspection = findProjectStage("Inspection");
    expect(approved.description.toLowerCase()).toContain(
      "client can start work",
    );
    expect(inspection.description.toLowerCase()).toContain("physical work");
    expect(findProjectStage("Completed").progressPercent).toBe(100);
  });
});
