import { describe, expect, it } from "vitest";
import type { ProjectDocumentNOC, ProjectMilestone } from "../types";
import { authorityCheckpoints, upcomingDates } from "./projectCheckpoints";

const doc = (
  overrides: Partial<ProjectDocumentNOC> & Pick<ProjectDocumentNOC, "id">,
): ProjectDocumentNOC => ({
  authority: "Dubai Municipality (DM)",
  category: "noc",
  title: "Building permit",
  reference_no: "DM-001",
  status: "under_review",
  ...overrides,
});

const milestone = (
  overrides: Partial<ProjectMilestone> & Pick<ProjectMilestone, "id">,
): ProjectMilestone => ({ title: "Step", completed: false, ...overrides });

describe("authorityCheckpoints", () => {
  it("marks an authority completed when its completion is recorded", () => {
    const rows = authorityCheckpoints({
      authorities: ["DM", "DCD"],
      completed_authorities: ["DM"],
      noc_documents: [],
    });
    expect(rows).toEqual([
      { authority: "DM", state: "completed" },
      { authority: "DCD", state: "waiting" },
    ]);
  });

  it("uses the status of the latest document of that authority", () => {
    const rows = authorityCheckpoints({
      authorities: ["DM"],
      completed_authorities: [],
      noc_documents: [
        doc({
          id: "1",
          status: "revision_required",
          submission_date: "2026-01-02",
        }),
        doc({
          id: "2",
          status: "approved",
          title: "Final NOC",
          approval_date: "2026-03-01",
        }),
        doc({ id: "3", authority: "DEWA", status: "expired" }),
      ],
    });
    expect(rows).toEqual([
      {
        authority: "DM",
        state: "approved",
        document: { title: "Final NOC", reference_no: "DM-001" },
      },
    ]);
  });

  it("does not match an authority code inside another word", () => {
    const rows = authorityCheckpoints({
      authorities: ["DM"],
      noc_documents: [doc({ id: "1", authority: "Admin office" })],
    });
    expect(rows[0].state).toBe("waiting");
  });

  it("returns nothing for a project without authorities", () => {
    expect(authorityCheckpoints({ noc_documents: [doc({ id: "1" })] })).toEqual(
      [],
    );
  });
});

describe("upcomingDates", () => {
  const now = new Date("2026-12-24T10:00:00");

  it("lists the next open milestone, permit, documents and handover, soonest first", () => {
    const dates = upcomingDates(
      {
        milestones: [
          milestone({
            id: "a",
            title: "Site visit",
            completed: true,
            due_date: "2026-10-01",
          }),
          milestone({
            id: "b",
            title: "Submit drawings",
            due_date: "2027-01-10",
          }),
          milestone({ id: "c", title: "Inspection", due_date: "2027-02-01" }),
        ],
        permit_expiry_date: "2027-01-05",
        noc_documents: [
          doc({ id: "1", title: "DCD NOC", expiry_date: "2026-12-20" }),
        ],
        target_completion_date: "2027-03-01",
      },
      now,
    );
    expect(dates.map((d) => [d.label, d.date, d.isPast])).toEqual([
      ["DCD NOC expires", "2026-12-20", true],
      ["Permit expires", "2027-01-05", false],
      ["Submit drawings", "2027-01-10", false],
      ["Target handover", "2027-03-01", false],
    ]);
  });

  it("is empty when the project has no dates", () => {
    expect(
      upcomingDates(
        { milestones: [], noc_documents: [], target_completion_date: null },
        now,
      ),
    ).toEqual([]);
  });
});
