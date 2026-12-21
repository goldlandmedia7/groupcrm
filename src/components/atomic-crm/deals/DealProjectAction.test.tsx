import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Deal, Project } from "../types";
import { DealProjectAction } from "./DealProjectAction";

const lead = { id: 12, tenant_id: 1, name: "Palm villa" } as Deal;

describe("DealProjectAction", () => {
  it("offers to convert a lead that has no project yet", async () => {
    const screen = await render(
      <StoryWrapper data={{ projects: [] }}>
        <DealProjectAction deal={lead} />
      </StoryWrapper>,
    );
    await screen.getByRole("button", { name: "Convert to project" }).click();
    await expect
      .element(screen.getByText("Advance payment received *"))
      .toBeVisible();
  });

  it("links to the project once the lead is converted", async () => {
    const screen = await render(
      <StoryWrapper
        data={{
          projects: [
            { id: 40, deal_id: 12, reference_no: "GL-PRJ-2026-010" } as Project,
          ],
        }}
      >
        <DealProjectAction deal={lead} />
      </StoryWrapper>,
    );
    await expect
      .element(screen.getByRole("link", { name: "Project GL-PRJ-2026-010" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Convert to project" }))
      .not.toBeInTheDocument();
  });
});
