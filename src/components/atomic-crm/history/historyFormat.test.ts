import { describe, expect, it } from "vitest";
import {
  actorName,
  describeAction,
  describeChanges,
  type HistoryEvent,
  type HistoryNames,
} from "./historyFormat";

const names: HistoryNames = {
  byUserId: new Map([["user-1", "Sara Khan"]]),
  bySalesId: new Map([[12, "Omar Ali"]]),
};

const event = (overrides: Partial<HistoryEvent>): HistoryEvent => ({
  id: 1,
  created_at: "2026-12-22T15:46:00Z",
  actor_user_id: "user-1",
  action: "project.updated",
  details: {},
  ...overrides,
});

describe("describeChanges", () => {
  it("reads a field edit with its old and new value", () => {
    expect(
      describeChanges(
        { status: { from: "in_progress", to: "completed" } },
        names,
      ),
    ).toEqual(["Status changed from In progress to Completed"]);
  });

  it("formats money, rates, dates and people", () => {
    expect(
      describeChanges(
        {
          contract_value: { from: 0, to: 185000 },
          vat_rate: { from: 0.05, to: 0 },
          target_completion_date: { from: null, to: "2027-03-15" },
          engineer_id: { from: null, to: 12 },
        },
        names,
      ),
    ).toEqual([
      "Contract value changed from AED 0 to AED 185,000",
      "VAT rate changed from 5% to 0%",
      "Target handover changed from empty to 15 Mar 2027",
      "Project lead changed from empty to Omar Ali",
    ]);
  });

  it("keeps phone numbers as written", () => {
    expect(
      describeChanges(
        { client_phone: { from: "0501234567", to: "0559876543" } },
        names,
      ),
    ).toEqual(["Client phone changed from 0501234567 to 0559876543"]);
  });

  it("names the milestones added, removed and ticked", () => {
    expect(
      describeChanges(
        {
          milestones: {
            list: {
              added: ["Submit drawings"],
              removed: ["Old step"],
              changed: [
                {
                  item: "Site survey",
                  field: "completed",
                  from: false,
                  to: true,
                },
                {
                  item: "Site survey",
                  field: "due_date",
                  from: null,
                  to: "2027-01-10",
                },
              ],
            },
          },
        },
        names,
      ),
    ).toEqual([
      "Added milestone “Submit drawings”",
      "Removed milestone “Old step”",
      "Marked milestone “Site survey” done",
      "“Site survey”: Due date changed from empty to 10 Jan 2027",
    ]);
  });

  it("says that large lists changed without listing them", () => {
    expect(describeChanges({ line_items: { changed: true } }, names)).toEqual([
      "Changed the line items",
    ]);
  });

  it("ignores events without changes", () => {
    expect(describeChanges(undefined, names)).toEqual([]);
  });
});

describe("describeAction", () => {
  it("names what was done to which record", () => {
    expect(describeAction(event({ action: "lead.created" }), "lead")).toBe(
      "created the lead",
    );
    expect(
      describeAction(event({ action: "invoice.updated" }), "invoice"),
    ).toBe("edited the invoice");
  });

  it("describes comments and reviews on a project", () => {
    expect(
      describeAction(
        event({ action: "project_note.created", details: { kind: "review" } }),
        "project",
      ),
    ).toBe("added a review");
    expect(
      describeAction(
        event({ action: "project_note.deleted", details: { kind: "comment" } }),
        "project",
      ),
    ).toBe("deleted a comment");
  });
});

describe("actorName", () => {
  it("names the person, or says someone when unknown", () => {
    expect(actorName(event({}), names)).toBe("Sara Khan");
    expect(actorName(event({ actor_user_id: "gone" }), names)).toBe("Someone");
  });
});
