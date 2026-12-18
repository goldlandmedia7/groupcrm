import { describe, expect, it } from "vitest";
import { describeWeekdays, groupMyTasks, isOverdue } from "./taskGroups";
import { buildTask } from "./workFixtures";

const NOW = new Date(2026, 11, 18, 12, 0);
const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour, 0).toISOString();

describe("groupMyTasks", () => {
  it("sorts open tasks into overdue, today, upcoming and no due date", () => {
    const groups = groupMyTasks(
      [
        buildTask({ id: 1, due_date: at(17, 9) }),
        buildTask({ id: 2, due_date: at(18, 9) }),
        buildTask({ id: 3, due_date: at(18, 17) }),
        buildTask({ id: 4, due_date: at(20, 9) }),
        buildTask({ id: 5, due_date: null }),
      ],
      NOW,
    );
    expect(groups.overdue.map((task) => task.id)).toEqual([1, 2]);
    expect(groups.today.map((task) => task.id)).toEqual([3]);
    expect(groups.upcoming.map((task) => task.id)).toEqual([4]);
    expect(groups.someday.map((task) => task.id)).toEqual([5]);
  });

  it("counts work handed in today as finished and drops older or cancelled work", () => {
    const groups = groupMyTasks(
      [
        buildTask({ id: 1, status: "done", completed_at: at(18, 10) }),
        buildTask({ id: 2, status: "awaiting_review", updated_at: at(18, 11) }),
        buildTask({ id: 3, status: "done", completed_at: at(16, 10) }),
        buildTask({ id: 4, status: "cancelled", due_date: at(17, 9) }),
      ],
      NOW,
    );
    expect(groups.finished.map((task) => task.id)).toEqual([1, 2]);
    expect(groups.overdue).toEqual([]);
  });
});

describe("isOverdue", () => {
  it("never flags finished or held-for-review work", () => {
    expect(isOverdue(buildTask({ due_date: at(17, 9) }), NOW)).toBe(true);
    expect(
      isOverdue(buildTask({ status: "done", due_date: at(17, 9) }), NOW),
    ).toBe(false);
    expect(
      isOverdue(
        buildTask({ status: "awaiting_review", due_date: at(17, 9) }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe("describeWeekdays", () => {
  it("names the common UAE work-week patterns", () => {
    expect(describeWeekdays([1, 2, 3, 4, 5, 6, 7])).toBe("Every day");
    expect(describeWeekdays([1, 2, 3, 4, 5])).toBe("Mon–Fri");
    expect(describeWeekdays([6, 1, 2, 3, 4, 5])).toBe("Mon–Sat");
    expect(describeWeekdays([1, 3])).toBe("Mon, Wed");
  });
});
