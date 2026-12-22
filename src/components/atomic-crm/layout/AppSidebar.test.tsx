import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";

import { SidebarProvider } from "@/components/ui/sidebar";
import { StoryWrapper } from "@/test/StoryWrapper";
import { AppSidebar } from "./AppSidebar";

const Shell = ({ defaultOpen = true }: { defaultOpen?: boolean }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <SidebarProvider open={open} onOpenChange={setOpen}>
      <AppSidebar />
      <div className="p-4">
        <label>
          Notes
          <input aria-label="Notes" />
        </label>
      </div>
    </SidebarProvider>
  );
};

const renderSidebar = (defaultOpen?: boolean) =>
  render(
    <StoryWrapper>
      <Shell defaultOpen={defaultOpen} />
    </StoryWrapper>,
  );

describe("AppSidebar", () => {
  it("lists the modules by area and marks the current page", async () => {
    await page.viewport(1400, 900);
    const screen = await renderSidebar();

    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    await expect.element(nav.getByText("Sales")).toBeVisible();
    await expect
      .element(nav.getByRole("link", { name: "Projects" }))
      .toBeVisible();
    await expect
      .element(nav.getByRole("link", { name: "Dashboard" }))
      .toHaveAttribute("aria-current", "page");
  });

  it("collapses to icons with the button and expands with the [ key", async () => {
    await page.viewport(1400, 900);
    const screen = await renderSidebar();

    await screen.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect
      .element(screen.getByRole("button", { name: "Expand sidebar" }))
      .toHaveAttribute("aria-expanded", "false");

    await userEvent.keyboard("[[");
    await expect
      .element(screen.getByRole("button", { name: "Collapse sidebar" }))
      .toHaveAttribute("aria-expanded", "true");
  });

  it("ignores the [ key while typing", async () => {
    await page.viewport(1400, 900);
    const screen = await renderSidebar();

    await screen.getByLabelText("Notes").click();
    await userEvent.keyboard("[[");

    await expect.element(screen.getByLabelText("Notes")).toHaveValue("[");
    await expect
      .element(screen.getByRole("button", { name: "Collapse sidebar" }))
      .toBeVisible();
  });
});
