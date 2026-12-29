import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { MemoryRouter } from "react-router";
import {
  CoreAdminContext,
  memoryStore,
  testDataProvider,
  type GetListResult,
} from "ra-core";
import { MANAGER, ME } from "../work/workFixtures";

const api = vi.hoisted(() => ({
  getOpenShift: vi.fn(),
  listShifts: vi.fn(),
  listShiftPeople: vi.fn(),
  listShiftTotals: vi.fn(),
  runClockAction: vi.fn(),
  correctShift: vi.fn(),
}));
const work = vi.hoisted(() => ({
  listAssignablePeople: vi.fn(),
  listPeopleNames: vi.fn(),
}));
vi.mock("./shiftApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));
vi.mock("../work/workApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...work,
}));

import "@/index.css";
import { ShiftsView } from "./ShiftsView";
import { buildShift, openShift } from "./shiftFixtures";

const person = (user_id: string, first_name: string, last_name: string) => ({
  user_id,
  first_name,
  last_name,
  department_name: null,
  manager_user_id: null,
});
const OMAR = person(MANAGER, "Omar", "Khalid");
const AISHA = person(ME, "Aisha", "Rahman");
const SARA = person("00000000-0000-4000-8000-0000000000c3", "Sara", "Ali");

const dataProvider = testDataProvider({
  getList: async () =>
    ({
      data: [{ id: 5, name: "Al Noor Villa" }],
      total: 1,
    }) as unknown as GetListResult<never>,
});

/** The Shifts tab as Omar, who manages Aisha and Sara. */
const renderView = () =>
  render(
    <MemoryRouter>
      <CoreAdminContext dataProvider={dataProvider} store={memoryStore()}>
        <ShiftsView
          context={{
            userId: MANAGER,
            tenantId: 1,
            workTenantId: 1,
            companies: [{ id: 1, name: "Goldland" }],
          }}
        />
      </CoreAdminContext>
    </MemoryRouter>,
  );

describe("ShiftsView", () => {
  beforeEach(() => {
    [...Object.values(api), ...Object.values(work)].forEach((mock) =>
      mock.mockReset(),
    );
    api.getOpenShift.mockResolvedValue(null);
    api.listShifts.mockResolvedValue([buildShift()]);
    api.listShiftPeople.mockResolvedValue([OMAR, AISHA, SARA]);
    api.listShiftTotals.mockResolvedValue([]);
    api.runClockAction.mockResolvedValue(undefined);
    api.correctShift.mockResolvedValue(undefined);
    work.listAssignablePeople.mockResolvedValue([OMAR, AISHA, SARA]);
    work.listPeopleNames.mockResolvedValue([OMAR, AISHA, SARA]);
  });

  it("shows a manager who worked, for how long, and who has not clocked in", async () => {
    await page.viewport(375, 812);
    const screen = await renderView();
    await expect
      .element(screen.getByRole("heading", { name: "Aisha Rahman" }))
      .toBeVisible();
    await expect.element(screen.getByText("2h 00m")).toBeVisible();
    await expect
      .element(screen.getByText("Omar Khalid, Sara Ali"))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(375);
    // The project name must not run under the Correct button.
    const project = screen
      .getByRole("listitem")
      .getByText("Al Noor Villa")
      .element()
      .getBoundingClientRect();
    const button = screen
      .getByRole("button", { name: "Correct Aisha Rahman's shift" })
      .element()
      .getBoundingClientRect();
    expect(project.top).toBeGreaterThanOrEqual(button.bottom);
  });

  it("clocks in on the chosen project", async () => {
    const screen = await renderView();
    await expect
      .element(screen.getByRole("option", { name: "Al Noor Villa" }))
      .toBeInTheDocument();
    await screen.getByLabelText("Project").selectOptions("5");
    await screen.getByRole("button", { name: "Clock in" }).click();
    await expect
      .poll(() => api.runClockAction.mock.calls[0]?.[0])
      .toEqual({ type: "in", tenantId: 1, projectId: 5, note: "" });
  });

  it("offers a break and clock-out while working", async () => {
    api.getOpenShift.mockResolvedValue(openShift(1, { user_id: MANAGER }));
    const screen = await renderView();
    await screen.getByRole("button", { name: "Take a break" }).click();
    await expect
      .poll(() => api.runClockAction.mock.calls[0]?.[0])
      .toEqual({ type: "break" });
    await screen.getByRole("button", { name: "Clock out" }).click();
    await expect
      .poll(() => api.runClockAction.mock.calls[1]?.[0])
      .toEqual({ type: "out" });
  });

  it("makes a manager give the real end and a reason to correct a forgotten shift", async () => {
    api.listShifts.mockResolvedValue([buildShift({ needs_review: true })]);
    const screen = await renderView();
    await expect.element(screen.getByText("Needs correction")).toBeVisible();
    await screen
      .getByRole("button", { name: "Correct Aisha Rahman's shift" })
      .click();
    const save = screen.getByRole("button", { name: "Save correction" });
    await expect.element(save).toBeDisabled();
    await screen.getByLabelText("Start").fill("2026-12-28T09:00");
    await screen.getByLabelText("End").fill("2026-12-28T18:00");
    await screen.getByLabelText("Reason").fill("Forgot to clock out");
    await save.click();
    await expect
      .poll(() => api.correctShift.mock.calls[0]?.[0])
      .toEqual({
        shiftId: 1,
        startedAt: new Date("2026-12-28T09:00").toISOString(),
        endedAt: new Date("2026-12-28T18:00").toISOString(),
        reason: "Forgot to clock out",
      });
  });

  it("shows why the database refused a correction", async () => {
    api.correctShift.mockRejectedValue(
      new Error("These times overlap another shift of this person"),
    );
    const screen = await renderView();
    await screen
      .getByRole("button", { name: "Correct Aisha Rahman's shift" })
      .click();
    await screen.getByLabelText("Reason").fill("Wrong day");
    await screen.getByRole("button", { name: "Save correction" }).click();
    await expect.element(screen.getByText(/overlap another/)).toBeVisible();
  });

  it("shows monthly hours per person and project", async () => {
    const row = {
      user_id: ME,
      project_id: null,
      project_name: null,
      days: 20,
      break_seconds: 36_000,
      needs_review: 1,
    };
    api.listShiftTotals.mockResolvedValue([
      { ...row, is_total: true, work_seconds: 576_000 },
      {
        ...row,
        is_total: false,
        project_id: 5,
        project_name: "Al Noor Villa",
        work_seconds: 360_000,
      },
      { ...row, is_total: false, work_seconds: 216_000 },
    ]);
    const screen = await renderView();
    await screen.getByRole("button", { name: "Month" }).click();
    await expect
      .element(screen.getByRole("cell", { name: "160h 00m" }))
      .toBeVisible();
    await expect
      .element(
        screen.getByText("Al Noor Villa 100h 00m · General work 60h 00m"),
      )
      .toBeVisible();
  });
});
