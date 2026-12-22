import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import { ME, buildTask } from "./workFixtures";

// Rows the signed-in user can see, by table; anything else is hidden by RLS.
const visibleRows: Record<string, Record<number, object>> = {
  projects: { 145: { name: "Bank fit-out", reference_no: "GLP-103-SEP-2026" } },
  deals: { 31: { name: "Villa extension enquiry" } },
};

vi.mock("../providers/supabase/supabase", () => ({
  getSupabaseClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (_column: string, id: number) => ({
          maybeSingle: async () => ({
            data: visibleRows[table]?.[id] ?? null,
            error: null,
          }),
        }),
      }),
    }),
  }),
}));

vi.mock("./checklistApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listChecklistProgress: vi.fn(async () => new Map()),
}));

import { TaskCard } from "./TaskCard";
import { TaskRecordLink } from "./TaskRecordLink";

const authProvider: AuthProvider = {
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  getIdentity: async () => ({ id: 7, user_id: ME, fullName: "Test User" }),
};

const wrap = (node: React.ReactNode) =>
  render(
    <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
      {node}
    </CoreAdminContext>,
  );

const card = (
  overrides: Parameters<typeof buildTask>[0],
  showRecord = true,
) => (
  <TaskCard
    task={buildTask(overrides)}
    viewerId={ME}
    people={new Map()}
    showRecord={showRecord}
    onOpen={() => undefined}
    onAction={() => undefined}
  />
);

describe("TaskRecordLink", () => {
  it("shows the project a task belongs to on its card", async () => {
    const screen = await wrap(card({ project_id: 145 }));

    await expect
      .element(screen.getByText("GLP-103-SEP-2026 · Bank fit-out"))
      .toBeVisible();
  });

  it("shows the lead for a task created from a lead", async () => {
    const screen = await wrap(card({ deal_id: 31 }));

    await expect
      .element(screen.getByText("Lead: Villa extension enquiry"))
      .toBeVisible();
  });

  it("names the record by number when the viewer cannot open it", async () => {
    const screen = await wrap(card({ project_id: 9 }));

    await expect.element(screen.getByText("Project #9")).toBeVisible();
  });

  it("leaves the project off cards shown inside that project", async () => {
    const screen = await wrap(
      card({ project_id: 145, text: "Site photos" }, false),
    );

    await expect.element(screen.getByText("Site photos")).toBeVisible();
    await expect
      .element(screen.getByText("GLP-103-SEP-2026 · Bank fit-out"))
      .not.toBeInTheDocument();
  });

  it("links to the project from the task details", async () => {
    const screen = await wrap(
      <TaskRecordLink task={{ project_id: 145, deal_id: null }} />,
    );

    await expect
      .element(
        screen.getByRole("link", { name: "GLP-103-SEP-2026 · Bank fit-out" }),
      )
      .toHaveAttribute("href", expect.stringContaining("/projects/145/show"));
  });
});
