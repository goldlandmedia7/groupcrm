import { render } from "vitest-browser-react";
import type { Meeting } from "../types";

vi.mock("./loadMeetingPanel", () => ({
  loadMeetingPanel: () => Promise.reject(new Error("offline")),
}));

import { LazyMeetingPanel } from "./LazyMeetingPanel";

describe("LazyMeetingPanel", () => {
  it("explains a call screen that cannot download and lets the person close it", async () => {
    // React reports the caught error; keep the test output readable.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const onEndCall = vi.fn();
    const screen = await render(
      <LazyMeetingPanel
        meeting={{ id: 1, title: "Site call" } as Meeting}
        onEndCall={onEndCall}
      />,
    );

    await expect
      .element(screen.getByText(/The call could not open/))
      .toBeVisible();
    await screen.getByRole("button", { name: "Close" }).click();

    expect(onEndCall).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});
