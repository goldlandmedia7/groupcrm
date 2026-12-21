import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import { MANAGER, ME } from "../work/workFixtures";
import type { MeetingOutcome, OutcomeKind } from "./outcomesApi";

const outcomesApi = vi.hoisted(() => ({
  listOutcomes: vi.fn(),
  addOutcome: vi.fn(),
  deleteOutcome: vi.fn(),
  createTaskFromOutcome: vi.fn(),
}));
const workApi = vi.hoisted(() => ({
  listAssignablePeople: vi.fn(),
  listPeopleNames: vi.fn(),
}));

vi.mock("./outcomesApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...outcomesApi,
}));
vi.mock("../work/workApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...workApi,
}));

import { MeetingOutcomesCard } from "./MeetingOutcomesCard";

const authProvider: AuthProvider = {
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  getIdentity: async () => ({ id: 7, user_id: ME, fullName: "Aisha Rahman" }),
  canAccess: async () => true,
};

const PEOPLE = [
  { user_id: ME, first_name: "Aisha", last_name: "Rahman" },
  { user_id: MANAGER, first_name: "Omar", last_name: "Khalid" },
];

const outcome = (
  id: number,
  kind: OutcomeKind,
  decision: string,
  overrides: Partial<MeetingOutcome> = {},
): MeetingOutcome => ({
  id,
  meeting_id: 5,
  kind,
  decision,
  created_by: ME,
  created_at: "2026-12-19T08:00:00.000Z",
  task_id: null,
  task: null,
  ...overrides,
});

// The server's outcomes, changed by the mocked calls like the real ones.
let items: MeetingOutcome[] = [];

const renderCard = (canEdit = true) =>
  render(
    <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
      <MeetingOutcomesCard meetingId={5} tenantId={1} canEdit={canEdit} />
    </CoreAdminContext>,
  );

describe("MeetingOutcomesCard", () => {
  beforeEach(() => {
    Object.values(outcomesApi).forEach((mock) => mock.mockReset());
    Object.values(workApi).forEach((mock) => mock.mockReset());
    items = [
      outcome(1, "decision", "Handover moves to Thursday"),
      outcome(2, "action", "Send the snag list", {
        task_id: 40,
        task: {
          id: 40,
          status: "in_progress",
          assignee_user_id: MANAGER,
          due_date: null,
        },
      }),
      outcome(3, "action", "Book the final inspection"),
    ];
    workApi.listAssignablePeople.mockResolvedValue(PEOPLE);
    workApi.listPeopleNames.mockResolvedValue(PEOPLE);
    outcomesApi.listOutcomes.mockImplementation(async () => items);
    outcomesApi.addOutcome.mockImplementation(
      async (_meetingId: number, kind: OutcomeKind, text: string) => {
        items = [...items, outcome(4, kind, text)];
      },
    );
    outcomesApi.createTaskFromOutcome.mockImplementation(
      async (outcomeId: number, assigneeUserId: string) => {
        items = items.map((item) =>
          item.id === outcomeId
            ? {
                ...item,
                task_id: 41,
                task: {
                  id: 41,
                  status: "todo",
                  assignee_user_id: assigneeUserId,
                  due_date: null,
                },
              }
            : item,
        );
        return 41;
      },
    );
  });

  it("lists outcomes and the task each action item became", async () => {
    renderCard();

    await expect
      .element(page.getByText("Handover moves to Thursday"))
      .toBeVisible();
    await expect.element(page.getByText("Task for Omar Khalid")).toBeVisible();
    await expect.element(page.getByText("In progress")).toBeVisible();
    await expect
      .element(
        page.getByText("1 action item has no task yet.", { exact: false }),
      )
      .toBeVisible();
  });

  it("records a decision", async () => {
    renderCard();

    await page.getByRole("radio", { name: "Decision" }).click();
    await page.getByLabelText("New outcome").fill("Client approved the tiles");
    await page.getByRole("button", { name: "Save outcome" }).click();

    await expect
      .element(page.getByText("Client approved the tiles"))
      .toBeVisible();
    await expect.element(page.getByLabelText("New outcome")).toHaveValue("");
  });

  it("turns an action item into a task for the chosen person", async () => {
    renderCard();

    await page.getByRole("button", { name: "Create task" }).click();
    await page.getByLabelText("Assign to").selectOptions("Aisha Rahman");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Create task" })
      .click();

    await expect.element(page.getByText("Task for Aisha Rahman")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Create task" }))
      .not.toBeInTheDocument();
  });

  it("keeps linked action items from being removed", async () => {
    renderCard();

    await expect
      .element(
        page.getByRole("button", { name: "Remove Book the final inspection" }),
      )
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Remove Send the snag list" }))
      .not.toBeInTheDocument();
  });

  it("is read-only for someone who cannot edit the meeting", async () => {
    renderCard(false);

    await expect
      .element(page.getByText("Book the final inspection"))
      .toBeVisible();
    await expect
      .element(page.getByLabelText("New outcome"))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Create task" }))
      .not.toBeInTheDocument();
  });
});
