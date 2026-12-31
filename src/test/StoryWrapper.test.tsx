import { useGetIdentity } from "ra-core";
import { expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { StoryWrapper } from "./StoryWrapper";

const WhoAmI = () => <p>Signed in as {useGetIdentity().identity?.fullName}</p>;

it("ignores the signed-in person an earlier test left in the phone's cache", async () => {
  await page.viewport(375, 812);
  localStorage.setItem(
    "REACT_QUERY_OFFLINE_CACHE",
    JSON.stringify({
      buster: "",
      timestamp: Date.now(),
      clientState: {
        mutations: [],
        queries: [
          {
            queryKey: ["auth", "getIdentity"],
            queryHash: JSON.stringify(["auth", "getIdentity"]),
            state: {
              data: { id: 0, fullName: "Earlier Test" },
              dataUpdateCount: 1,
              dataUpdatedAt: Date.now(),
              error: null,
              errorUpdateCount: 0,
              errorUpdatedAt: 0,
              fetchFailureCount: 0,
              fetchFailureReason: null,
              fetchMeta: null,
              isInvalidated: false,
              status: "success",
              fetchStatus: "idle",
            },
          },
        ],
      },
    }),
  );

  const screen = await render(
    <StoryWrapper
      authProvider={{ getIdentity: async () => ({ id: 1, fullName: "Me" }) }}
    >
      <WhoAmI />
    </StoryWrapper>,
  );

  await expect.element(screen.getByText("Signed in as Me")).toBeVisible();
});
