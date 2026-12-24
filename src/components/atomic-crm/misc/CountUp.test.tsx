import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { CountUp } from "./CountUp";

describe("CountUp", () => {
  // Tests run with reduced motion, as a user who turned animations off.
  it("shows the final figure at once when motion is reduced", async () => {
    const screen = await render(
      <CountUp
        value={52950}
        format={(n) => `AED ${n.toLocaleString("en-AE")}`}
      />,
    );

    await expect.element(screen.getByText("AED 52,950")).toBeVisible();
  });

  it("follows a changed value", async () => {
    const screen = await render(<CountUp value={3} />);
    await expect.element(screen.getByText("3")).toBeVisible();

    await screen.rerender(<CountUp value={7} />);
    await expect.element(screen.getByText("7")).toBeVisible();
  });
});
