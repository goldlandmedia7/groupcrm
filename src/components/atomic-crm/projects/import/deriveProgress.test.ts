import { describe, expect, it } from "vitest";
import { deriveProgress } from "./deriveProgress";

describe("deriveProgress", () => {
  it.each([
    ["", "in_progress", "new_project"],
    ["PROJECT CANCELLED", "cancelled", "new_project"],
    ["Work completed, completion pending", "in_progress", "inspection"],
    ["Inspection scheduled", "in_progress", "inspection"],
    ["Comments received from DM", "in_progress", "comments_received"],
    ["Drawings submitted to DCD", "in_progress", "submitted"],
    ["Approved, waiting for contractor", "in_progress", "approved"],
    ["COMPLETED", "completed", "completed"],
    ["Drawings under preparation", "in_progress", "drawings_prepared"],
    ["Client on hold", "on_hold", "new_project"],
    ["Permit expired, approved", "delayed", "approved"],
  ])("reads %j as %s at %s", (note, status, stageId) => {
    expect(deriveProgress(note)).toEqual({ status, stageId });
  });

  it("does not treat 'not completed' as a finished project", () => {
    expect(deriveProgress("Not completed").status).not.toBe("completed");
  });
});
