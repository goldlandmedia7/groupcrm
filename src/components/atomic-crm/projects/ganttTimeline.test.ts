import { describe, expect, it } from "vitest";
import type { ProjectMilestone } from "../types";
import type { WorkTask } from "../work/workTypes";
import { barPosition, buildGanttItems, buildTimeline } from "./ganttTimeline";

const task = (overrides: Partial<WorkTask>): WorkTask => ({
  id: 1,
  tenant_id: 1,
  text: "Task",
  description: null,
  status: "todo",
  priority: "normal",
  due_date: "2027-01-20",
  assignee_user_id: null,
  assigned_by: null,
  contact_id: null,
  project_id: 7,
  deal_id: null,
  lead_id: null,
  review_required: false,
  hold_reason: null,
  review_comment: null,
  started_at: null,
  completed_at: null,
  recurrence_id: null,
  created_at: "2027-01-05T09:00:00Z",
  updated_at: "2027-01-05T09:00:00Z",
  ...overrides,
});

const milestone = (overrides: Partial<ProjectMilestone>): ProjectMilestone => ({
  id: "m1",
  title: "Handover",
  completed: false,
  due_date: "2027-02-01",
  ...overrides,
});

describe("buildGanttItems", () => {
  it("shows nothing invented when the project has no milestones or tasks", () => {
    expect(buildGanttItems([], [])).toEqual({ items: [], undatedCount: 0 });
  });

  it("counts undated milestones and tasks instead of giving them a date", () => {
    const result = buildGanttItems(
      [milestone({ due_date: null })],
      [task({ due_date: null })],
    );
    expect(result.items).toHaveLength(0);
    expect(result.undatedCount).toBe(2);
  });

  it("leaves cancelled tasks out of the plan", () => {
    const result = buildGanttItems([], [task({ status: "cancelled" })]);
    expect(result).toEqual({ items: [], undatedCount: 0 });
  });

  it("runs a task from when it started to its due date, with its real status", () => {
    const [item] = buildGanttItems(
      [],
      [
        task({
          status: "awaiting_review",
          started_at: "2027-01-10T08:00:00Z",
        }),
      ],
    ).items;
    expect(item.start).toEqual(new Date(2027, 0, 10));
    expect(item.end).toEqual(new Date(2027, 0, 20));
    expect(item.status).toBe("in_progress");
  });

  it("never starts a task after its due date", () => {
    const [item] = buildGanttItems(
      [],
      [task({ created_at: "2027-02-01T08:00:00Z", due_date: "2027-01-20" })],
    ).items;
    expect(item.start).toEqual(item.end);
  });

  it("places a milestone on its due date and marks completed ones done", () => {
    const [item] = buildGanttItems([milestone({ completed: true })], []).items;
    expect(item.start).toEqual(new Date(2027, 1, 1));
    expect(item.end).toEqual(new Date(2027, 1, 1));
    expect(item.status).toBe("done");
  });
});

describe("buildTimeline", () => {
  const today = new Date(2027, 0, 13); // a Wednesday
  const { items } = buildGanttItems([milestone({})], [task({})]);

  it("covers every item and today in Monday-first weeks", () => {
    const timeline = buildTimeline(items, today, "weeks");
    expect(timeline.start).toEqual(new Date(2027, 0, 4));
    const end = new Date(timeline.start);
    end.setDate(end.getDate() + timeline.totalDays);
    expect(end > new Date(2027, 1, 1)).toBe(true);
  });

  it("uses whole calendar months in the months scale", () => {
    const timeline = buildTimeline(items, today, "months");
    expect(timeline.columns.map((c) => c.label)).toEqual([
      "Jan 2027",
      "Feb 2027",
    ]);
    expect(timeline.totalDays).toBe(31 + 28);
  });

  it("still shows the current week when there is nothing dated", () => {
    const timeline = buildTimeline([], today, "weeks");
    expect(timeline.columns).toHaveLength(1);
  });
});

describe("barPosition", () => {
  it("measures a bar in days from the start of the timeline", () => {
    const timeline = buildTimeline([], new Date(2027, 0, 4), "weeks");
    const position = barPosition(
      timeline,
      new Date(2027, 0, 5),
      new Date(2027, 0, 6),
    );
    expect(position.left).toBeCloseTo((1 / 7) * 100);
    expect(position.width).toBeCloseTo((2 / 7) * 100);
  });
});
