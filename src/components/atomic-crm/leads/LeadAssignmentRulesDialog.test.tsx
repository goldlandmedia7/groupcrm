import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore } from "ra-core";
import type { LeadAssignmentRule, RuleCandidate } from "./leadRulesApi";

const api = vi.hoisted(() => ({
  listLeadRules: vi.fn(),
  listRuleCandidates: vi.fn(),
  createLeadRule: vi.fn(),
  updateLeadRule: vi.fn(),
  deleteLeadRule: vi.fn(),
}));
vi.mock("./leadRulesApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

import { LeadAssignmentRulesDialog } from "./LeadAssignmentRulesDialog";

const OMAR = "00000000-0000-0000-0000-00000000000a";
const SARA = "00000000-0000-0000-0000-00000000000b";
const people: RuleCandidate[] = [
  {
    user_id: OMAR,
    first_name: "Omar",
    last_name: "Khan",
    email: "omar@example.com",
    role_label: "Sales",
  },
  {
    user_id: SARA,
    first_name: "Sara",
    last_name: "Ali",
    email: "sara@example.com",
    role_label: "Sales",
  },
];
const websiteRule: LeadAssignmentRule = {
  id: 5,
  tenant_id: 1,
  name: "Website leads",
  source: "website",
  assignee_user_ids: [OMAR, SARA],
  is_active: true,
  position: 0,
  next_index: 1,
  last_assigned_at: null,
};

const renderDialog = () =>
  render(
    <CoreAdminContext store={memoryStore()}>
      <LeadAssignmentRulesDialog
        tenantId={1}
        companyName="Goldland"
        onClose={() => undefined}
      />
    </CoreAdminContext>,
  );

describe("LeadAssignmentRulesDialog", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.listRuleCandidates.mockResolvedValue(people);
    api.createLeadRule.mockResolvedValue(undefined);
    api.updateLeadRule.mockResolvedValue(undefined);
  });

  it("shows each rule's source, the people in turn and who gets the next lead", async () => {
    api.listLeadRules.mockResolvedValue([websiteRule]);
    renderDialog();

    const rule = page.getByRole("listitem", { name: "Website leads" });
    await expect.element(rule).toBeVisible();
    await expect
      .poll(() => rule.element().textContent)
      .toMatch(/Website form · Omar Khan, Sara Ali/);
    expect(rule.element().textContent).toMatch(/Next: Sara Ali/);
  });

  it("adds a rule with the people in the order they were ticked", async () => {
    api.listLeadRules.mockResolvedValue([]);
    renderDialog();

    await page.getByRole("button", { name: "Add rule" }).click();
    await page.getByLabelText("Rule name").fill("WhatsApp enquiries");
    await page.getByLabelText("Lead source").selectOptions("whatsapp");
    await page.getByRole("checkbox", { name: /Sara Ali/ }).click();
    await page.getByRole("checkbox", { name: /Omar Khan/ }).click();
    await expect
      .element(page.getByText(/Omar Khan · Sales \(turn 2\)/))
      .toBeVisible();
    await page.getByRole("button", { name: "Save rule" }).click();

    await expect.poll(() => api.createLeadRule.mock.calls.length).toBe(1);
    expect(api.createLeadRule).toHaveBeenCalledWith(1, {
      name: "WhatsApp enquiries",
      source: "whatsapp",
      assignee_user_ids: [SARA, OMAR],
    });
  });

  it("cannot save a rule without anyone in it", async () => {
    api.listLeadRules.mockResolvedValue([]);
    renderDialog();

    await page.getByRole("button", { name: "Add rule" }).click();
    await page.getByLabelText("Rule name").fill("Empty");

    await expect
      .element(page.getByRole("button", { name: "Save rule" }))
      .toBeDisabled();
  });

  it("pauses a rule", async () => {
    api.listLeadRules.mockResolvedValue([websiteRule]);
    renderDialog();

    await page.getByRole("switch", { name: "Website leads active" }).click();

    await expect
      .poll(() => api.updateLeadRule.mock.calls[0])
      .toEqual([5, { is_active: false }]);
  });
});
