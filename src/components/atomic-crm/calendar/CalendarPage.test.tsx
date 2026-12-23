import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Db } from "../providers/fakerest/dataGenerator/types";
import { CalendarPage } from "./CalendarPage";

const data = {
  tasks: [
    {
      id: 1,
      text: "Submit DEWA drawings",
      status: "todo",
      due_date: "2027-01-20T00:00:00.000Z",
      tenant_id: 1,
    },
    {
      id: 2,
      text: "Cancelled task",
      status: "cancelled",
      due_date: "2027-01-20T00:00:00.000Z",
      tenant_id: 1,
    },
  ],
  deals: [
    {
      id: 3,
      name: "Villa fit-out",
      stage: "HOT",
      expected_closing_date: "2027-01-28",
      archived_at: null,
      tenant_id: 1,
    },
    {
      id: 6,
      name: "Warehouse MEP upgrade",
      stage: "WARM",
      next_follow_up: "2027-01-19T07:00:00.000Z",
      archived_at: null,
      tenant_id: 1,
    },
  ],
  leads: [
    {
      id: 9,
      stage: "WARM",
      service: "Office renovation",
      next_followup_at: "2027-01-21T10:30:00.000Z",
      archived_at: null,
      tenant_id: 1,
    },
  ],
  meetings: [
    {
      id: 4,
      title: "Client handover",
      status: "scheduled",
      scheduled_start: "2027-01-22T09:00:00.000Z",
      scheduled_end: "2027-01-22T09:30:00.000Z",
      tenant_id: 1,
    },
  ],
  meeting_participants: [],
} as unknown as Partial<Db>;

const JANUARY_ALL = "/calendar?month=2027-01&scope=all";

describe("CalendarPage", () => {
  it("shows tasks, follow-ups, closings and meetings in the agenda, without cancelled tasks", async () => {
    const screen = await render(
      <StoryWrapper data={data} initialEntries={[`${JANUARY_ALL}&view=agenda`]}>
        <CalendarPage />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByRole("link", { name: /Submit DEWA drawings/ }))
      .toHaveAttribute("href", "/my-day?task=1");
    await expect
      .element(
        screen.getByRole("link", { name: /Expected close: Villa fit-out/ }),
      )
      .toHaveAttribute("href", "/deals/3/show");
    await expect
      .element(
        screen.getByRole("link", { name: /Follow up: Office renovation/ }),
      )
      .toHaveAttribute("href", "/leads/9/show");
    await expect
      .element(screen.getByRole("link", { name: /Client handover/ }))
      .toHaveAttribute("href", "/meetings/4/show");
    await expect
      .element(
        screen.getByRole("link", { name: /Follow up: Warehouse MEP upgrade/ }),
      )
      .toHaveAttribute("href", "/deals/6/show");
    expect(screen.getByText("Cancelled task").query()).toBeNull();
  });

  it("hides a type when its chip is turned off", async () => {
    const screen = await render(
      <StoryWrapper data={data} initialEntries={[`${JANUARY_ALL}&view=agenda`]}>
        <CalendarPage />
      </StoryWrapper>,
    );

    await expect.element(screen.getByText("Client handover")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Meetings" }));
    await expect
      .element(screen.getByText("Client handover"))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByText("Submit DEWA drawings"))
      .toBeVisible();
  });

  it("shows no lead items to someone who may not open leads", async () => {
    const screen = await render(
      <StoryWrapper
        data={data}
        initialEntries={[`${JANUARY_ALL}&view=agenda`]}
        authProvider={{
          canAccess: async ({ resource }) =>
            resource !== "deals" && resource !== "leads",
        }}
      >
        <CalendarPage />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByText("Submit DEWA drawings"))
      .toBeVisible();
    expect(screen.getByText(/Villa fit-out/).query()).toBeNull();
    expect(screen.getByText(/Office renovation/).query()).toBeNull();
    expect(screen.getByText(/Warehouse MEP upgrade/).query()).toBeNull();
    expect(
      screen.getByRole("button", { name: "Lead follow-ups" }).query(),
    ).toBeNull();
  });

  it("opens a day's full list from the month grid", async () => {
    const screen = await render(
      <StoryWrapper data={data} initialEntries={[`${JANUARY_ALL}&view=month`]}>
        <CalendarPage />
      </StoryWrapper>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: /Friday 22 January, 1 item$/ }),
    );
    const day = screen.getByRole("region", { name: "Selected day" });
    await expect.element(day.getByText("Friday 22 January 2027")).toBeVisible();
    await expect.element(day.getByText("Client handover")).toBeVisible();
  });
});
