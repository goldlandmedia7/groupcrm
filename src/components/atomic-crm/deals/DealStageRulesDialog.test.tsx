import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore } from "ra-core";
import type { DealStageRule } from "./stageRulesApi";

const api = vi.hoisted(() => ({
  listStageRules: vi.fn(),
  saveStageRule: vi.fn(),
  deleteStageRule: vi.fn(),
}));
vi.mock("./stageRulesApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

import { DealStageRulesDialog } from "./DealStageRulesDialog";

const wonRule: DealStageRule = {
  id: 3,
  tenant_id: 1,
  to_stage: "WON",
  required_fields: ["amount", "quotation"],
  is_active: true,
};

const renderDialog = () =>
  render(
    <CoreAdminContext store={memoryStore()}>
      <DealStageRulesDialog
        tenantId={1}
        companyName="Goldland"
        onClose={() => undefined}
      />
    </CoreAdminContext>,
  );

describe("DealStageRulesDialog", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.listStageRules.mockResolvedValue([wonRule]);
    api.saveStageRule.mockResolvedValue(undefined);
    api.deleteStageRule.mockResolvedValue(undefined);
  });

  it("lists every pipeline stage with what it requires", async () => {
    renderDialog();

    const won = page.getByRole("listitem", { name: "Won" });
    await expect.element(won).toBeVisible();
    await expect
      .poll(() => won.element().textContent)
      .toMatch(/Requires: Amount, Quotation/);
    expect(
      page.getByRole("listitem", { name: "Hot" }).element().textContent,
    ).toMatch(/No requirements/);
  });

  it("adds a rule to a stage that had none", async () => {
    renderDialog();

    await page.getByRole("button", { name: "Edit Lost" }).click();
    await page.getByRole("checkbox", { name: "Reason" }).click();
    await page.getByRole("button", { name: "Save" }).click();

    await expect.poll(() => api.saveStageRule.mock.calls.length).toBe(1);
    expect(api.saveStageRule).toHaveBeenCalledWith(
      1,
      undefined,
      "LOST",
      ["reason"],
      true,
    );
  });

  it("cannot save a rule that requires nothing", async () => {
    renderDialog();

    await page.getByRole("button", { name: "Edit Won" }).click();
    await page.getByRole("checkbox", { name: "Amount" }).click();
    await page.getByRole("checkbox", { name: "Quotation" }).click();

    await expect
      .element(page.getByRole("button", { name: "Save" }))
      .toBeDisabled();
  });

  it("pauses an existing rule without losing what it requires", async () => {
    renderDialog();

    await page.getByRole("button", { name: "Edit Won" }).click();
    await page.getByRole("switch", { name: "Won rule active" }).click();
    await page.getByRole("button", { name: "Save" }).click();

    await expect.poll(() => api.saveStageRule.mock.calls.length).toBe(1);
    expect(api.saveStageRule).toHaveBeenCalledWith(
      1,
      wonRule,
      "WON",
      ["amount", "quotation"],
      false,
    );
  });
});
