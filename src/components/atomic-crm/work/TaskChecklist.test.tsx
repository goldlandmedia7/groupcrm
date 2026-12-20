import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import { ME, MANAGER, buildTask } from "./workFixtures";
import type { ChecklistItem } from "./checklistApi";

const checklistApi = vi.hoisted(() => ({
  listChecklist: vi.fn(),
  listChecklistProgress: vi.fn(),
  addChecklistItem: vi.fn(),
  setChecklistItemDone: vi.fn(),
  deleteChecklistItem: vi.fn(),
}));
const workApi = vi.hoisted(() => ({
  listTaskActivity: vi.fn(),
  addTaskComment: vi.fn(),
}));

vi.mock("./checklistApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...checklistApi,
}));
vi.mock("./workApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...workApi,
}));

import { TaskDrawer } from "./TaskDrawer";
import { TaskCard } from "./TaskCard";

const buildAuthProvider = (canEdit: boolean): AuthProvider => ({
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  getIdentity: async () => ({ id: 7, user_id: ME, fullName: "Aisha Rahman" }),
  canAccess: async ({ action }) => action !== "edit" || canEdit,
});

const step = (overrides: Partial<ChecklistItem>): ChecklistItem => ({
  id: 1,
  task_id: 1,
  title: "Measure the site",
  is_done: false,
  position: 0,
  done_by: null,
  done_at: null,
  ...overrides,
});

// The server's checklist, changed by the mocked functions like the real ones.
let items: ChecklistItem[] = [];

const renderDrawer = (canEdit = true, status = buildTask().status) =>
  render(
    <CoreAdminContext
      authProvider={buildAuthProvider(canEdit)}
      store={memoryStore()}
    >
      <TaskDrawer
        task={buildTask({ status })}
        viewerId={ME}
        people={new Map()}
        onAction={() => undefined}
        onClose={() => undefined}
      />
    </CoreAdminContext>,
  );

describe("task checklist", () => {
  beforeEach(() => {
    Object.values(checklistApi).forEach((mock) => mock.mockReset());
    Object.values(workApi).forEach((mock) => mock.mockReset());
    items = [
      step({ id: 1, title: "Measure the site", is_done: true, done_by: ME }),
      step({ id: 2, title: "Send the drawings", position: 1 }),
    ];
    workApi.listTaskActivity.mockResolvedValue([]);
    checklistApi.listChecklist.mockImplementation(async () => items);
    checklistApi.listChecklistProgress.mockImplementation(
      async () =>
        new Map([
          [
            1,
            {
              task_id: 1,
              total: items.length,
              done: items.filter((item) => item.is_done).length,
            },
          ],
        ]),
    );
    checklistApi.setChecklistItemDone.mockImplementation(
      async (id: number, isDone: boolean) => {
        items = items.map((item) =>
          item.id === id ? { ...item, is_done: isDone } : item,
        );
      },
    );
    checklistApi.addChecklistItem.mockImplementation(
      async (_taskId: number, title: string) => {
        items = [...items, step({ id: 3, title, position: 2 })];
      },
    );
    checklistApi.deleteChecklistItem.mockImplementation(async (id: number) => {
      items = items.filter((item) => item.id !== id);
    });
  });

  it("shows the steps with how many are done", async () => {
    renderDrawer();

    await expect.element(page.getByText("Send the drawings")).toBeVisible();
    const checklist = page.getByRole("region", { name: "Checklist" });
    await expect.element(checklist.getByText("1/2")).toBeVisible();
    await expect
      .element(page.getByRole("checkbox", { name: "Measure the site" }))
      .toBeChecked();
  });

  it("ticks a step and updates the progress", async () => {
    renderDrawer();

    await page.getByRole("checkbox", { name: "Send the drawings" }).click();

    await expect
      .element(page.getByRole("checkbox", { name: "Send the drawings" }))
      .toBeChecked();
    const checklist = page.getByRole("region", { name: "Checklist" });
    await expect.element(checklist.getByText("2/2")).toBeVisible();
  });

  it("adds and removes steps", async () => {
    renderDrawer();

    await page.getByLabelText("New checklist step").fill("Get client sign-off");
    await page.getByRole("button", { name: "Add step" }).click();
    await expect.element(page.getByText("Get client sign-off")).toBeVisible();
    await expect
      .element(page.getByLabelText("New checklist step"))
      .toHaveValue("");

    await page.getByRole("button", { name: "Remove Measure the site" }).click();
    await expect
      .element(page.getByText("Measure the site"))
      .not.toBeInTheDocument();
  });

  it("is read-only for someone who cannot edit tasks", async () => {
    renderDrawer(false);

    await expect.element(page.getByText("Send the drawings")).toBeVisible();
    await expect
      .element(page.getByRole("checkbox", { name: "Send the drawings" }))
      .toBeDisabled();
    await expect
      .element(page.getByLabelText("New checklist step"))
      .not.toBeInTheDocument();
  });

  it("is locked on a finished task", async () => {
    renderDrawer(true, "done");

    await expect
      .element(page.getByText("Reopen the task to change its checklist."))
      .toBeVisible();
    await expect
      .element(page.getByRole("checkbox", { name: "Send the drawings" }))
      .toBeDisabled();
    await expect
      .element(page.getByLabelText("New checklist step"))
      .not.toBeInTheDocument();
  });

  it("shows checklist progress on the task card", async () => {
    render(
      <CoreAdminContext
        authProvider={buildAuthProvider(true)}
        store={memoryStore()}
      >
        <TaskCard
          task={buildTask({ assigned_by: MANAGER })}
          viewerId={ME}
          people={new Map()}
          onOpen={() => undefined}
          onAction={() => undefined}
        />
      </CoreAdminContext>,
    );

    await expect
      .element(page.getByLabelText("Checklist 1 of 2 done"))
      .toBeVisible();
  });
});
