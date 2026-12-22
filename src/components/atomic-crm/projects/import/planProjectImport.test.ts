import { describe, expect, it } from "vitest";
import type { Project } from "../../types";
import { parseProjectSheet } from "./parseProjectSheet";
import { planProjectImport } from "./planProjectImport";

const NOW = new Date("2026-12-21T00:00:00Z");
const HEADER = [
  "NO",
  "PROJECT NAME",
  "LOCATION",
  "AUTHORITIES",
  "GENERAL NOTE",
];

const rowsOf = (...rows: string[][]) =>
  parseProjectSheet([HEADER, ...rows], NOW).projects;

const existing = (overrides: Partial<Project>): Project =>
  ({
    id: 7,
    tenant_id: 1,
    reference_no: "GLP-01-JAN-2025",
    name: "Villa",
    site_location: "Jumeirah",
    authorities: ["DM"],
    completed_authorities: [],
    permit_expiry_date: null,
    start_date: "2025-01-01",
    status: "in_progress",
    current_stage: "New Project",
    progress_percent: 10,
    scope_summary: "",
    ...overrides,
  }) as Project;

describe("planProjectImport", () => {
  it("creates projects that are not in the CRM yet, keeping the sheet reference", () => {
    const plan = planProjectImport(
      rowsOf(["GLP-02-FEB-2026", "Office", "JLT", "DM", "Submitted"]),
      [],
      1,
      NOW,
    );

    expect(plan.creates).toBe(1);
    const [action] = plan.actions;
    expect(action.kind).toBe("create");
    if (action.kind !== "create") return;
    expect(action.data).toMatchObject({
      tenant_id: 1,
      reference_no: "GLP-02-FEB-2026",
      current_stage: "Submitted",
      target_completion_date: null,
    });
    const doneMilestones = action.data.milestones.filter((m) => m.completed);
    expect(doneMilestones.map((m) => m.title)).toEqual([
      "New Project",
      "Site Visited",
      "Drawings Prepared",
    ]);
  });

  it("updates only the fields that changed, matching the reference in any case", () => {
    const plan = planProjectImport(
      rowsOf(["glp-01-jan-2025", "Villa", "Palm Jumeirah", "DM", ""]),
      [existing({})],
      1,
      NOW,
    );

    expect(plan.updates).toBe(1);
    const [action] = plan.actions;
    expect(action.kind === "update" && action.changes).toEqual({
      site_location: "Palm Jumeirah",
    });
  });

  it("changes nothing when the sheet matches the CRM", () => {
    const plan = planProjectImport(
      rowsOf(["GLP-01-JAN-2025", "Villa", "Jumeirah", "DM", ""]),
      [existing({})],
      1,
      NOW,
    );
    expect(plan).toMatchObject({ creates: 0, updates: 0, unchanged: 1 });
  });

  it("never matches a project of another company", () => {
    const plan = planProjectImport(
      rowsOf(["GLP-01-JAN-2025", "Villa", "Jumeirah", "DM", ""]),
      [existing({ tenant_id: 2 })],
      1,
      NOW,
    );
    expect(plan.creates).toBe(1);
  });
});
