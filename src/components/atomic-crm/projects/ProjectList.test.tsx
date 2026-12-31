import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Project } from "../types";
import { ProjectList } from "./ProjectList";

const importedProject = {
  id: 1,
  tenant_id: 1,
  reference_no: "GLP-02-FEB-2026",
  name: "Marina office",
  site_location: null,
  authorities: ["DM", "DCD"],
  completed_authorities: ["DM"],
  permit_expiry_date: null,
  start_date: null,
  target_completion_date: null,
  status: "in_progress",
  current_stage: "Submitted",
  progress_percent: 50,
  contract_value: 0,
  scope_summary: "",
  milestones: [],
  daily_logs: [],
  noc_documents: [],
  team_members: [],
  created_at: "2026-12-01T00:00:00Z",
} as unknown as Project;

const renderList = (projects: Project[]) =>
  render(
    <StoryWrapper data={{ projects }}>
      <ProjectList />
    </StoryWrapper>,
  );

type Screen = Awaited<ReturnType<typeof renderList>>;

const rowNames = (screen: Screen) =>
  Array.from(
    screen.container.querySelectorAll('[data-testid="project-row"]'),
    (row) => row.querySelector("td span")?.textContent,
  );

describe("ProjectList", () => {
  beforeEach(async () => {
    await page.viewport(1280, 900);
  });

  it("shows paid, balance and payment due under the contract amount", async () => {
    const screen = await render(
      <StoryWrapper
        data={
          {
            projects: [{ ...importedProject, contract_value: 100000 }],
            project_payments: [
              {
                id: 1,
                tenant_id: 1,
                contract_amount: 100000,
                advance_paid: 20000,
                invoices_paid: 0,
                paid: 20000,
                paid_with_vat: 20000,
                balance: 80000,
                payment_due: 10500,
                next_due_date: "2099-01-15",
              },
            ],
          } as never
        }
      >
        <ProjectList />
      </StoryWrapper>,
    );

    const row = screen.getByRole("row").filter({ hasText: "Marina office" });
    for (const text of [
      "With VAT 105,000",
      "Paid 20,000",
      "Balance 80,000",
      "Due 10,500",
    ]) {
      await expect.element(row.getByText(text)).toBeVisible();
    }
  });

  it("shows a plain header and imported projects without a due date or value", async () => {
    const screen = await renderList([importedProject]);

    await expect
      .element(screen.getByRole("heading", { name: "Projects", level: 1 }))
      .toBeVisible();
    const row = screen.getByRole("row").filter({ hasText: "Marina office" });
    await vi.waitFor(() => {
      const text = row.element().textContent ?? "";
      expect(text).toContain("GLP-02-FEB-2026");
      expect(text).toContain("4. Submitted");
      expect(text).toContain("In progress");
      expect(text).toContain("No due date");
      expect(text).toContain("Not set");
      expect(text).not.toContain("AED 0");
    });
    // One company in view: no company name on the row.
    expect(row.element().textContent).not.toContain("Goldland");
  });

  it("finds projects by authority and offers to clear filters when nothing matches", async () => {
    const screen = await renderList([importedProject]);
    const search = screen.getByRole("searchbox", { name: "Search projects" });

    await search.fill("dcd");
    await vi.waitFor(() => expect(rowNames(screen)).toEqual(["Marina office"]));

    await search.fill("xyz");
    await expect
      .element(screen.getByText("No projects match these filters"))
      .toBeVisible();
    await screen.getByRole("button", { name: "Clear filters" }).click();
    await vi.waitFor(() => expect(rowNames(screen)).toEqual(["Marina office"]));
  });

  it("shows which authority projects wait on and lists only those when clicked", async () => {
    const dewaProject = {
      ...importedProject,
      id: 4,
      name: "Jumeirah villa",
      authorities: ["DEWA"],
      completed_authorities: [],
      engineer_id: 7,
      created_at: "2026-11-01T00:00:00Z",
    } as unknown as Project;
    const screen = await renderList([importedProject, dewaProject]);

    const dcd = screen.getByRole("button", {
      name: "DCD: 1 open project waiting",
    });
    await expect.element(dcd).toBeVisible();
    // DM already gave its completion on the Marina project.
    await expect
      .element(screen.getByRole("button", { name: /^DM:/ }))
      .not.toBeInTheDocument();

    await screen
      .getByRole("button", { name: "DEWA: 1 open project waiting" })
      .click();
    await vi.waitFor(() =>
      expect(rowNames(screen)).toEqual(["Jumeirah villa"]),
    );
    await expect.element(screen.getByText("Waiting on DEWA")).toBeVisible();

    // The watch list: the Marina project has no lead.
    await screen.getByRole("button", { name: "No project lead: 1" }).click();
    await vi.waitFor(() => expect(rowNames(screen)).toEqual(["Marina office"]));

    await screen
      .getByRole("button", { name: "Stop showing only: No project lead" })
      .click();
    await vi.waitFor(() =>
      expect(rowNames(screen)).toEqual(["Marina office", "Jumeirah villa"]),
    );
  });

  it("shows where projects sit in the stage pipeline and lists a stage when clicked", async () => {
    const approved = {
      ...importedProject,
      id: 5,
      name: "Approved villa",
      current_stage: "Approved",
      created_at: "2026-11-01T00:00:00Z",
    } as unknown as Project;
    const screen = await renderList([importedProject, approved]);

    await expect
      .element(screen.getByRole("heading", { name: "Stage pipeline" }))
      .toBeVisible();
    const column = screen.getByRole("button", {
      name: "6. Approved: 1 project",
    });
    await column.click();

    await expect.element(column).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() =>
      expect(rowNames(screen)).toEqual(["Approved villa"]),
    );
  });

  it("names the company on each row when several companies are in view", async () => {
    const abbadi = {
      ...importedProject,
      id: 3,
      tenant_id: 2,
      name: "Villa automation",
      reference_no: "ATP-01",
    } as unknown as Project;
    const screen = await renderList([importedProject, abbadi]);

    const row = screen.getByRole("row").filter({ hasText: "Villa automation" });
    // Two companies take a moment longer to render under a full test run.
    await vi.waitFor(
      () => expect(row.element().textContent).toContain("ATP-01 · Abbadi Tech"),
      { timeout: 5000 },
    );
  });

  it("keeps cancelled projects out of the stages and lists them last, under 9. Cancelled", async () => {
    const cancelled = {
      ...importedProject,
      id: 2,
      name: "Cancelled warehouse",
      status: "cancelled",
      current_stage: "Submitted",
      created_at: "2026-12-05T00:00:00Z",
    } as unknown as Project;
    const screen = await renderList([cancelled, importedProject]);

    await expect
      .element(screen.getByRole("button", { name: "4. Submitted (1)" }))
      .toBeVisible();
    const cancelledChip = screen.getByRole("button", {
      name: "9. Cancelled (1)",
    });
    await expect.element(cancelledChip).toBeVisible();

    // Newer, but cancelled: shown after the live project.
    await vi.waitFor(() =>
      expect(rowNames(screen)).toEqual([
        "Marina office",
        "Cancelled warehouse",
      ]),
    );

    await screen.getByRole("button", { name: "4. Submitted (1)" }).click();
    await vi.waitFor(() => expect(rowNames(screen)).toEqual(["Marina office"]));

    await cancelledChip.click();
    await expect.element(cancelledChip).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() =>
      expect(rowNames(screen)).toEqual(["Cancelled warehouse"]),
    );
  });
});
