import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { DragDropContext } from "@hello-pangea/dnd";
import { CoreAdminContext, memoryStore } from "ra-core";

import { CONFIGURATION_STORE_KEY } from "../root/ConfigurationContext";
import { DealColumn } from "./DealColumn";

const renderColumn = () =>
  render(
    <CoreAdminContext
      store={memoryStore({
        [CONFIGURATION_STORE_KEY]: {
          currency: "AED",
          dealStages: [{ value: "INITIATED", label: "Initiated" }],
        },
      })}
    >
      <DragDropContext onDragEnd={() => undefined}>
        <DealColumn stage="INITIATED" deals={[]} />
      </DragDropContext>
    </CoreAdminContext>,
  );

describe("DealColumn", () => {
  it("shows an empty column as 0 leads worth AED 0, with a drop hint", async () => {
    renderColumn();

    await expect.element(page.getByText("Initiated")).toBeVisible();
    await expect.element(page.getByText("No leads")).toBeVisible();
    await expect
      .element(page.getByText("AED 0", { exact: true }))
      .toBeVisible();
    await expect.element(page.getByText("0", { exact: true })).toBeVisible();
    expect(document.body.textContent).not.toContain("0.00");
  });
});
