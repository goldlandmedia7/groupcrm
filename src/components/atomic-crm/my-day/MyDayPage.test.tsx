import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { MemoryRouter } from "react-router";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import { MANAGER, ME, buildTask } from "../work/workFixtures";

const api = vi.hoisted(() => ({
  listTasks: vi.fn(),
  changeTaskStatus: vi.fn(),
  listAssignablePeople: vi.fn(),
  listPeopleNames: vi.fn(),
  listReports: vi.fn(),
  generateRecurringTasks: vi.fn(),
}));

vi.mock("../work/workApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));
vi.mock("../meetings/livekitService", () => ({
  isSupabaseBackendAvailable: () => true,
}));
vi.mock("../work/checklistApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listChecklistProgress: async () => new Map(),
}));
vi.mock("@/hooks/useRealtimeSync", () => ({ useRealtimeSync: () => {} }));

import { MyDayPage } from "./MyDayPage";

const authProvider: AuthProvider = {
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  getIdentity: async () => ({ id: 7, user_id: ME, fullName: "Aisha Rahman" }),
};

const PEOPLE = [
  {
    user_id: ME,
    first_name: "Aisha",
    last_name: "Rahman",
    department_name: "Sales",
    manager_user_id: MANAGER,
  },
  {
    user_id: MANAGER,
    first_name: "Omar",
    last_name: "Khalid",
    department_name: "Sales",
    manager_user_id: null,
  },
];

const hoursFromNow = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000).toISOString();

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/my-day"]}>
      <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
        <MyDayPage />
      </CoreAdminContext>
    </MemoryRouter>,
  );

describe("MyDayPage", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.listAssignablePeople.mockResolvedValue(PEOPLE);
    api.listPeopleNames.mockResolvedValue(PEOPLE);
    api.listReports.mockResolvedValue([]);
    api.generateRecurringTasks.mockResolvedValue(undefined);
    api.listTasks.mockResolvedValue([
      buildTask({
        id: 1,
        text: "Call Al Noor about payment",
        due_date: hoursFromNow(-30),
      }),
      buildTask({
        id: 2,
        text: "Upload site photos",
        due_date: hoursFromNow(0.5),
      }),
      buildTask({
        id: 3,
        text: "Approve Omar's BOQ",
        status: "awaiting_review",
        assignee_user_id: MANAGER,
        assigned_by: ME,
      }),
    ]);
  });

  it("shows overdue work, today's work and the review queue on a phone", async () => {
    await page.viewport(375, 812);
    const screen = await renderPage();

    await expect
      .element(screen.getByText("Call Al Noor about payment"))
      .toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: /Overdue/ }))
      .toBeVisible();
    await expect
      .element(screen.getByText("Waiting for your review (1)"))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Approve" }))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(375);
  });

  it("asks for a reason before putting a task on hold and sends it", async () => {
    api.changeTaskStatus.mockImplementation(async (id: number, change) =>
      buildTask({ id, status: change.status, hold_reason: change.holdReason }),
    );
    const screen = await renderPage();

    await screen.getByRole("button", { name: "Hold" }).first().click();
    await expect.element(screen.getByRole("dialog")).toBeVisible();
    await screen
      .getByLabelText("Why is it on hold?")
      .fill("Waiting for client drawings");
    await screen
      .getByRole("dialog")
      .getByRole("button", { name: "Hold" })
      .click();

    await expect
      .poll(() => api.changeTaskStatus.mock.calls[0])
      .toEqual([
        1,
        { status: "on_hold", holdReason: "Waiting for client drawings" },
      ]);
  });
});
