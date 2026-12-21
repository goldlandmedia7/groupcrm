import { describe, expect, it } from "vitest";
import { parseProjectSheet } from "./parseProjectSheet";

const NOW = new Date("2026-12-21T00:00:00Z");
const HEADER = [
  "NO",
  "PROJECT NAME",
  "DRAWINGS SIDE PENDINGS",
  "LOCATION",
  "AUTHORITIES",
  "PERMIT EXPIRY DATE",
  "COMPLETION",
  "GENERAL NOTE",
];

const parse = (rows: string[][]) => parseProjectSheet(rows, NOW);

describe("parseProjectSheet", () => {
  it("ignores the title, section and repeated header rows", () => {
    const sheet = parse([
      ["GOLDLAND PROJECTS SHEET"],
      HEADER,
      ["PROJECTS -2025"],
      [
        "GLP-01-JAN-2025",
        "Villa fit-out",
        "",
        "Jumeirah",
        "DM",
        "",
        "",
        "COMPLETED",
      ],
      [],
      HEADER,
      ["GLP-02-FEB-2026", "Office", "", "JLT", "DMCC", "", "", ""],
    ]);

    expect(sheet.errors).toEqual([]);
    expect(sheet.projects.map((project) => project.reference_no)).toEqual([
      "GLP-01-JAN-2025",
      "GLP-02-FEB-2026",
    ]);
    expect(sheet.projects[0]).toMatchObject({
      line: 4,
      start_date: "2025-01-01",
      status: "completed",
      current_stage: "Completed",
      progress_percent: 100,
      authorities: ["DM"],
      completed_authorities: ["DM"],
    });
  });

  it("reports the columns it needs when the header row is missing", () => {
    const sheet = parse([
      ["Name", "Location"],
      ["Villa", "Jumeirah"],
    ]);
    expect(sheet.projects).toEqual([]);
    expect(sheet.missingColumns).toEqual(["NO (reference)", "PROJECT NAME"]);
  });

  it("skips placeholder rows and refuses empty or repeated references", () => {
    const sheet = parse([
      HEADER,
      ["GLP-54-MAR-2025", "(CLIENT TBC)", "", "", "", "", "", ""],
      ["GLP-92-OCT-2026", "NUMBER IS MISSING", "", "", "", "", "", ""],
      ["", "Shop without number", "", "", "", "", "", ""],
      ["GLP-03-JAN-2025", "Warehouse", "", "", "", "", "", ""],
      ["glp-03-jan-2025", "Warehouse copy", "", "", "", "", "", ""],
    ]);

    expect(sheet.skipped.map((row) => row.reference)).toEqual([
      "GLP-54-MAR-2025",
      "GLP-92-OCT-2026",
    ]);
    expect(sheet.errors.map((row) => row.reason)).toEqual([
      "The NO (reference) is empty.",
      "The reference glp-03-jan-2025 is already used on line 5.",
    ]);
    expect(sheet.projects).toHaveLength(1);
  });

  it("reads COMPLETION as who completion is needed from on ongoing projects", () => {
    const sheet = parse([
      HEADER,
      ["GLP-04-MAR-2026", "Clinic", "", "", "DM", "", "DCD", "Submitted to DM"],
      [
        "GLP-05-MAR-2026",
        "Cafe",
        "",
        "",
        "DM, DCD",
        "",
        "DONE",
        "Inspection pending",
      ],
    ]);

    expect(sheet.projects[0].authorities).toEqual(["DM", "DCD"]);
    expect(sheet.projects[0].completed_authorities).toEqual([]);
    expect(sheet.projects[1].completed_authorities).toEqual(["DM", "DCD"]);
  });

  it("keeps unreadable cells in the summary and warns about them", () => {
    const sheet = parse([
      HEADER,
      [
        "GLP-90-AUG-2016",
        "Gym",
        "MEP",
        "",
        "DRAWING ONLY",
        "work completed",
        "",
        "Approved",
      ],
    ]);
    const [project] = sheet.projects;

    expect(project.start_date).toBeNull();
    expect(project.permit_expiry_date).toBeNull();
    expect(project.warnings).toHaveLength(3);
    expect(project.scope_summary).toContain(
      "Authorities (sheet): DRAWING ONLY",
    );
    expect(project.scope_summary).toContain("Permit (sheet): work completed");
    expect(project.scope_summary).toContain("Drawings pending: MEP");
  });

  it("reads a permit date written in the sheet", () => {
    const sheet = parse([
      HEADER,
      ["GLP-06-JUN-2026", "Retail", "", "", "DM", "31-Aug-26", "", ""],
    ]);
    expect(sheet.projects[0].permit_expiry_date).toBe("2026-08-31");
    expect(sheet.projects[0].warnings).toEqual([]);
  });
});
