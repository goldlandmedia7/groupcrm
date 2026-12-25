import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { buildCompany, StoryWrapper } from "@/test/StoryWrapper";
import { ActivityLog } from "./ActivityLog";

describe("ActivityLog", () => {
  // The feed is a database view guarded by the rules of the records it
  // lists; it has no permission of its own. Asking for one (as ra-core's
  // list check does) refused everyone and sent the dashboard to Access denied.
  it("shows the feed without asking for an activity_log permission", async () => {
    // Arrange: access is granted for everything except "activity_log".
    const screen = await render(
      <StoryWrapper
        authProvider={{
          canAccess: async ({ resource }) => resource !== "activity_log",
        }}
        data={{
          companies: [
            buildCompany({
              id: 1,
              name: "Harbour View Holdings",
              created_at: "2026-12-20T09:00:00.000Z",
            }),
          ],
        }}
      >
        <ActivityLog />
      </StoryWrapper>,
    );

    // Assert: the activity is listed instead of the Access denied page.
    await expect
      .element(screen.getByText(/Harbour View Holdings/).first())
      .toBeVisible();
    expect(screen.getByText("Access denied").query()).toBeNull();
  });
});
