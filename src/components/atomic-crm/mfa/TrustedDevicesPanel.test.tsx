import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

const api = vi.hoisted(() => ({
  devices: [] as Array<Record<string, string | null>>,
  forgetTrustedDevices: vi.fn(),
}));
vi.mock("./trustedDevice", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listTrustedDevices: async () => api.devices,
  forgetTrustedDevices: api.forgetTrustedDevices,
}));

import { TrustedDevicesPanel } from "./TrustedDevicesPanel";

describe("TrustedDevicesPanel", () => {
  beforeEach(() => {
    api.devices = [
      {
        id: "d1",
        label: "Chrome on Windows",
        created_at: "2026-12-19T08:00:00Z",
        expires_at: "2027-01-18T08:00:00Z",
        last_used_at: null,
      },
    ];
    api.forgetTrustedDevices.mockReset();
    api.forgetTrustedDevices.mockImplementation(async () => {
      api.devices = [];
    });
  });

  it("lists trusted browsers and forgets them all", async () => {
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <TrustedDevicesPanel />
      </QueryClientProvider>,
    );

    await expect.element(page.getByText("Chrome on Windows")).toBeVisible();
    await page.getByRole("button", { name: "Forget all devices" }).click();

    await expect.element(page.getByText(/^None\./)).toBeVisible();
    expect(api.forgetTrustedDevices).toHaveBeenCalledTimes(1);
  });
});
