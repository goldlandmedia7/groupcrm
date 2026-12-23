import { describe, expect, it } from "vitest";
import {
  closingToEvent,
  dayKey,
  dealFollowupToEvent,
  followupToEvent,
  groupByDay,
  meetingToEvent,
  monthGridDays,
  monthGridRange,
  taskToEvent,
} from "./calendarEvents";

describe("month grid", () => {
  it("starts on the Monday before the 1st when the month starts on a Sunday", () => {
    // 1 August 2027 is a Sunday.
    const { start, end } = monthGridRange(new Date(2027, 7, 1));
    expect(dayKey(start)).toBe("2027-07-26");
    expect(dayKey(end)).toBe("2027-09-06");
  });

  it("covers whole weeks, including a leap February", () => {
    const days = monthGridDays(new Date(2028, 1, 1));
    expect(days.length % 7).toBe(0);
    expect(days.map(dayKey)).toContain("2028-02-29");
    expect(days[0].getDay()).toBe(1);
  });
});

describe("mapping records to calendar items", () => {
  it("shows a task on its due day and links to it in My Day", () => {
    const event = taskToEvent({
      id: 5,
      text: "Submit DEWA drawings",
      status: "todo",
      due_date: "2027-01-20T00:00:00+00:00",
    });
    expect(event).toMatchObject({
      kind: "task",
      title: "Submit DEWA drawings",
      allDay: true,
      isDone: false,
      href: "/my-day?task=5",
    });
    expect(dayKey(event!.start)).toBe("2027-01-20");
  });

  it("leaves out cancelled tasks and tasks without a due date", () => {
    expect(
      taskToEvent({ id: 1, status: "cancelled", due_date: "2027-01-20" }),
    ).toBeNull();
    expect(taskToEvent({ id: 2, status: "todo", due_date: null })).toBeNull();
  });

  it("names a lead follow-up after the contact, then the service", () => {
    const withContact = followupToEvent({
      id: 9,
      stage: "WARM",
      next_followup_at: "2027-01-21T10:30:00+04:00",
      contacts: { first_name: "Sara", last_name: "Khan" },
    });
    expect(withContact?.title).toBe("Follow up: Sara Khan");
    expect(withContact?.href).toBe("/leads/9/show");
    expect(withContact?.allDay).toBe(false);

    const withService = followupToEvent({
      id: 10,
      stage: "NEW",
      service: "Fit-out",
      next_followup_at: "2027-01-21T10:30:00+04:00",
    });
    expect(withService?.title).toBe("Follow up: Fit-out");
  });

  it("prefers the lead's own title for an inbox follow-up", () => {
    const event = followupToEvent({
      id: 11,
      title: "Retail unit fit-out",
      next_followup_at: "2027-01-21T10:30:00+04:00",
      contacts: { first_name: "Sara", last_name: "Khan" },
    });
    expect(event?.title).toBe("Follow up: Retail unit fit-out");
  });

  it("shows a Leads board follow-up from the deal's next_follow_up", () => {
    const event = dealFollowupToEvent({
      id: 6,
      name: "Warehouse MEP upgrade",
      stage: "WARM",
      next_follow_up: "2027-01-19T11:00:00+04:00",
    });
    expect(event).toMatchObject({
      kind: "followup",
      title: "Follow up: Warehouse MEP upgrade",
      allDay: false,
      href: "/deals/6/show",
    });
    expect(
      dealFollowupToEvent({
        id: 7,
        stage: "WON",
        next_follow_up: "2027-01-19T11:00:00+04:00",
      }),
    ).toBeNull();
  });

  it("drops follow-ups and closing dates once a lead is won, lost or junk", () => {
    for (const stage of ["WON/CONVERTED", "LOST", "JUNK", "won"]) {
      expect(
        followupToEvent({ id: 1, stage, next_followup_at: "2027-01-21" }),
      ).toBeNull();
      expect(
        closingToEvent({ id: 1, stage, expected_closing_date: "2027-01-21" }),
      ).toBeNull();
    }
  });

  it("shows an open deal's expected closing date as an all-day item", () => {
    const event = closingToEvent({
      id: 3,
      name: "Villa fit-out",
      stage: "HOT",
      expected_closing_date: "2027-01-31",
    });
    expect(event).toMatchObject({
      title: "Expected close: Villa fit-out",
      allDay: true,
      href: "/deals/3/show",
    });
  });

  it("keeps meetings with their times and marks ended ones done", () => {
    const event = meetingToEvent({
      id: 4,
      title: "Client handover",
      status: "ended",
      scheduled_start: "2027-01-22T09:00:00Z",
      scheduled_end: "2027-01-22T09:30:00Z",
    });
    expect(event?.isDone).toBe(true);
    expect(event?.end).not.toBeNull();
    expect(event?.href).toBe("/meetings/4/show");
    expect(
      meetingToEvent({
        id: 5,
        status: "cancelled",
        scheduled_start: "2027-01-22T09:00:00Z",
      }),
    ).toBeNull();
  });
});

describe("groupByDay", () => {
  it("puts all-day items first, then timed items by start time", () => {
    const events = [
      meetingToEvent({
        id: 1,
        title: "Late",
        scheduled_start: "2027-01-22T15:00:00",
      }),
      meetingToEvent({
        id: 2,
        title: "Early",
        scheduled_start: "2027-01-22T08:00:00",
      }),
      taskToEvent({ id: 3, text: "Due today", due_date: "2027-01-22" }),
      taskToEvent({ id: 4, text: "Another day", due_date: "2027-01-23" }),
    ].filter((e) => e !== null);

    const byDay = groupByDay(events);
    expect(byDay.get("2027-01-22")?.map((e) => e.title)).toEqual([
      "Due today",
      "Early",
      "Late",
    ]);
    expect(byDay.get("2027-01-23")).toHaveLength(1);
  });
});
