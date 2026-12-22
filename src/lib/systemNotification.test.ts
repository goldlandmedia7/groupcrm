import { afterEach, describe, expect, it, vi } from "vitest";
import { routeUrl, showSystemNotification } from "./systemNotification";

const allow = (permission: NotificationPermission) =>
  vi.spyOn(Notification, "permission", "get").mockReturnValue(permission);

describe("showSystemNotification", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows nothing unless the person allowed notifications", async () => {
    allow("default");
    const getRegistration = vi.spyOn(navigator.serviceWorker, "getRegistration");

    expect(await showSystemNotification("New task")).toBe(false);
    expect(getRegistration).not.toHaveBeenCalled();
  });

  it("goes through the service worker and opens the page when tapped", async () => {
    allow("granted");
    const showNotification = vi.fn(async () => undefined);
    vi.spyOn(navigator.serviceWorker, "getRegistration").mockResolvedValue({
      showNotification,
    } as unknown as ServiceWorkerRegistration);

    const shown = await showSystemNotification("Task assigned", {
      body: "Survey the site",
      route: "/my-day?task=4",
      tag: "alert-9",
    });

    expect(shown).toBe(true);
    expect(showNotification).toHaveBeenCalledWith(
      "Task assigned",
      expect.objectContaining({
        body: "Survey the site",
        tag: "alert-9",
        data: { url: routeUrl("/my-day?task=4") },
      }),
    );
    expect(routeUrl("/my-day?task=4")).toMatch(/\/#\/my-day\?task=4$/);
  });
});
