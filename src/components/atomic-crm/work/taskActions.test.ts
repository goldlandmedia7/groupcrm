import { describe, expect, it } from "vitest";
import { availableActions, toStatusChange } from "./taskActions";
import { MANAGER, ME, buildTask } from "./workFixtures";

const labels = (task = buildTask(), viewer = ME) =>
  availableActions(task, viewer).map((spec) => spec.label);

describe("availableActions", () => {
  it("lets the assignee start, hold and finish a new task but not cancel it", () => {
    expect(labels()).toEqual(["Start", "Hold", "Done"]);
  });

  it("asks the assignee to submit reviewed work instead of marking it done", () => {
    expect(
      labels(buildTask({ status: "in_progress", review_required: true })),
    ).toEqual(["Hold", "Submit for review"]);
  });

  it("offers approve and send back to the reviewer, nothing to the assignee", () => {
    const task = buildTask({
      status: "awaiting_review",
      review_required: true,
    });
    expect(labels(task, MANAGER)).toEqual(["Approve", "Send back"]);
    expect(labels(task, ME)).toEqual([]);
  });

  it("lets the person who assigned a task cancel it", () => {
    expect(labels(buildTask(), MANAGER)).toContain("Cancel task");
  });

  it("requires a reason before holding or sending back", () => {
    const actions = availableActions(
      buildTask({ status: "awaiting_review" }),
      MANAGER,
    );
    expect(
      actions.find((spec) => spec.action === "send_back")?.needs,
    ).toBeTruthy();
    expect(
      availableActions(buildTask(), ME).find((spec) => spec.action === "hold")
        ?.needs,
    ).toBeTruthy();
  });
});

describe("toStatusChange", () => {
  it("sends the hold reason and the review comment with the status", () => {
    expect(toStatusChange("hold", "Waiting for drawings")).toEqual({
      status: "on_hold",
      holdReason: "Waiting for drawings",
    });
    expect(toStatusChange("send_back", "Add VAT")).toEqual({
      status: "in_progress",
      reviewComment: "Add VAT",
    });
    expect(toStatusChange("approve")).toEqual({ status: "done" });
  });
});
