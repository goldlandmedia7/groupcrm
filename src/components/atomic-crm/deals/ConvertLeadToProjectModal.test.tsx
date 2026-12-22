import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Deal } from "../types";
import { ConvertLeadToProjectModal } from "./ConvertLeadToProjectModal";

const api = vi.hoisted(() => ({ convertLeadToProject: vi.fn() }));
vi.mock("./convertLeadApi", () => api);

const lead = {
  id: 12,
  tenant_id: 1,
  name: "Palm villa approvals",
  amount: 120000,
  description: "DM and DCD approvals",
  stage: "HOT",
} as Deal;

const renderModal = () =>
  render(
    <StoryWrapper data={{ deals: [lead] }}>
      <ConvertLeadToProjectModal deal={lead} open onClose={() => {}} />
    </StoryWrapper>,
  );

describe("ConvertLeadToProjectModal", () => {
  beforeEach(() => {
    api.convertLeadToProject.mockReset();
  });

  it("will not convert until the advance payment is entered", async () => {
    const screen = await renderModal();
    await screen.getByLabelText("Site location *").fill("Palm Jumeirah");

    await screen.getByRole("button", { name: "Convert to project" }).click();

    await expect
      .element(screen.getByText("Advance received must be a number"))
      .toBeVisible();
    expect(api.convertLeadToProject).not.toHaveBeenCalled();
  });

  it("converts the lead with its advance and opens the new project", async () => {
    api.convertLeadToProject.mockResolvedValue({
      id: 40,
      reference_no: "GL-PRJ-2026-010",
    });
    const screen = await renderModal();

    await screen.getByLabelText("Advance amount (AED) *").fill("30000");
    await screen.getByLabelText("Reference").fill("TRX-778");
    await screen.getByLabelText("Site location *").fill("Palm Jumeirah");
    await screen.getByRole("button", { name: "Convert to project" }).click();

    await expect
      .element(screen.getByText("Lead converted to project GL-PRJ-2026-010"))
      .toBeVisible();
    const [deal, input] = api.convertLeadToProject.mock.calls[0];
    expect(deal.id).toBe(12);
    expect(input).toMatchObject({
      advanceAmount: 30000,
      advanceMethod: "bank_transfer",
      advanceReference: "TRX-778",
      contractValue: 120000,
      siteLocation: "Palm Jumeirah",
    });
  });

  it("shows why the CRM refused the conversion", async () => {
    api.convertLeadToProject.mockRejectedValue(
      new Error("This lead is already project GL-PRJ-2026-003"),
    );
    const screen = await renderModal();

    await screen.getByLabelText("Advance amount (AED) *").fill("30000");
    await screen.getByLabelText("Paid by *").selectOptions("cash");
    await screen.getByLabelText("Site location *").fill("Palm Jumeirah");
    await screen.getByRole("button", { name: "Convert to project" }).click();

    await expect
      .element(screen.getByText("This lead is already project GL-PRJ-2026-003"))
      .toBeVisible();
  });
});
