import { describe, expect, it } from "vitest";
import type { Project } from "../types";
import { matchesFocus, pendingByAuthority, watchCounts } from "./projectFocus";

const now = new Date("2026-12-24T09:00:00");

const project = (overrides: Partial<Project>): Project =>
  ({
    id: 1,
    tenant_id: 1,
    name: "Test project",
    status: "in_progress",
    authorities: [],
    completed_authorities: [],
    permit_expiry_date: null,
    target_completion_date: null,
    engineer_id: 7,
    ...overrides,
  }) as unknown as Project;

describe("pendingByAuthority", () => {
  it("counts open projects still waiting on each authority, most first", () => {
    const counts = pendingByAuthority([
      project({ id: 1, authorities: ["DCD", "DEWA"] }),
      project({
        id: 2,
        authorities: ["DCD", "DM"],
        completed_authorities: ["DM"],
      }),
      project({ id: 3, authorities: ["DEWA", "DCD"] }),
    ]);

    expect(counts).toEqual([
      { authority: "DCD", count: 3 },
      { authority: "DEWA", count: 2 },
    ]);
  });

  it("leaves out completed and cancelled projects", () => {
    const counts = pendingByAuthority([
      project({ id: 1, status: "completed", authorities: ["DCD"] }),
      project({ id: 2, status: "cancelled", authorities: ["DCD"] }),
      project({ id: 3, status: "on_hold", authorities: ["DCD"] }),
    ]);

    expect(counts).toEqual([{ authority: "DCD", count: 1 }]);
  });

  it("counts a project once even if an authority is listed twice", () => {
    expect(
      pendingByAuthority([project({ authorities: ["DM", "DM"] })]),
    ).toEqual([{ authority: "DM", count: 1 }]);
  });
});

describe("watchCounts", () => {
  it("flags overdue handovers, permits and projects without a lead", () => {
    const counts = watchCounts(
      [
        project({ id: 1, target_completion_date: "2026-12-01" }),
        project({ id: 2, permit_expiry_date: "2026-12-20" }),
        project({ id: 3, permit_expiry_date: "2027-01-10" }),
        project({ id: 4, permit_expiry_date: "2027-06-01", engineer_id: null }),
        // Closed projects need no action.
        project({
          id: 5,
          status: "completed",
          target_completion_date: "2026-01-01",
          engineer_id: null,
        }),
      ],
      now,
    );

    expect(counts).toEqual({
      overdue: 1,
      permit_expired: 1,
      permit_expiring: 1,
      no_lead: 1,
    });
  });
});

describe("matchesFocus", () => {
  it("keeps only open projects waiting on the chosen authority", () => {
    const focus = { kind: "authority", authority: "DEWA" } as const;

    expect(matchesFocus(project({ authorities: ["DEWA"] }), focus, now)).toBe(
      true,
    );
    expect(
      matchesFocus(
        project({ authorities: ["DEWA"], completed_authorities: ["DEWA"] }),
        focus,
        now,
      ),
    ).toBe(false);
    expect(
      matchesFocus(
        project({ status: "completed", authorities: ["DEWA"] }),
        focus,
        now,
      ),
    ).toBe(false);
  });
});
