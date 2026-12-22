import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { HistoryEvent } from "./historyFormat";

const api = vi.hoisted(() => ({
  listRecordHistory: vi.fn(),
  listHistoryNames: vi.fn(),
}));

vi.mock("./recordHistoryApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));
vi.mock("../meetings/livekitService", () => ({
  isSupabaseBackendAvailable: () => true,
}));
vi.mock("@/hooks/useRealtimeSync", () => ({ useRealtimeSync: () => {} }));

import { RecordHistory, RecordHistoryToggle } from "./RecordHistory";

const edit: HistoryEvent = {
  id: 2,
  created_at: "2026-12-22T15:46:00Z",
  actor_user_id: "user-1",
  action: "project.updated",
  details: {
    project_id: 145,
    changes: { current_stage: { from: "Submitted", to: "Approved" } },
  },
};
const created: HistoryEvent = {
  id: 1,
  created_at: "2026-12-20T09:00:00Z",
  actor_user_id: "user-2",
  action: "project.created",
  details: { project_id: 145 },
};

const wrap = (node: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {node}
    </QueryClientProvider>,
  );

describe("RecordHistory", () => {
  beforeEach(() => {
    api.listRecordHistory.mockReset();
    api.listHistoryNames.mockResolvedValue({
      byUserId: new Map([
        ["user-1", "Sara Khan"],
        ["user-2", "Omar Ali"],
      ]),
      bySalesId: new Map(),
    });
  });

  it("lists who changed what, newest first", async () => {
    api.listRecordHistory.mockResolvedValue([edit, created]);
    const screen = await wrap(<RecordHistory kind="project" recordId={145} />);

    await expect
      .element(screen.getByText("Stage changed from Submitted to Approved"))
      .toBeVisible();
    await expect.element(screen.getByText("Sara Khan")).toBeVisible();
    await expect.element(screen.getByText("edited the project")).toBeVisible();
    await expect.element(screen.getByText("Omar Ali")).toBeVisible();
    await expect.element(screen.getByText("created the project")).toBeVisible();
    expect(api.listRecordHistory).toHaveBeenCalledWith("project", 145);
  });

  it("says when nothing has been recorded", async () => {
    api.listRecordHistory.mockResolvedValue([]);
    const screen = await wrap(<RecordHistory kind="lead" recordId={3} />);

    await expect
      .element(screen.getByText("No changes recorded yet."))
      .toBeVisible();
  });

  it("shows the reason when the history cannot be loaded", async () => {
    api.listRecordHistory.mockRejectedValue(new Error("Network down"));
    const screen = await wrap(<RecordHistory kind="lead" recordId={3} />);

    await expect
      .element(screen.getByText(/Could not load the history\. Network down/))
      .toBeVisible();
  });

  it("loads the history only when it is opened", async () => {
    api.listRecordHistory.mockResolvedValue([edit]);
    const screen = await wrap(
      <RecordHistoryToggle kind="quotation" recordId={8} />,
    );
    const toggle = screen.getByRole("button", { name: "History" });

    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    expect(api.listRecordHistory).not.toHaveBeenCalled();

    await toggle.click();
    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
    await expect.element(screen.getByText("Sara Khan")).toBeVisible();
    expect(api.listRecordHistory).toHaveBeenCalledWith("quotation", 8);
  });
});
