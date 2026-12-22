import { describe, expect, it } from "vitest";
import { MOBILE_NAV_ITEMS } from "./mobileNavItems";
import { SIDEBAR_NAV_GROUPS } from "./sidebarNavGroups";

describe("SIDEBAR_NAV_GROUPS", () => {
  it("lists every desktop module exactly once", () => {
    const sidebarPaths = SIDEBAR_NAV_GROUPS.flatMap((group) =>
      group.items.map((item) => item.to),
    );
    const desktopPaths = MOBILE_NAV_ITEMS.map((item) => item.to).filter(
      (path) => path !== "/tasks",
    );

    expect(new Set(sidebarPaths).size).toBe(sidebarPaths.length);
    expect([...sidebarPaths].sort()).toEqual([...desktopPaths].sort());
  });

  it("keeps the phone-only tasks page out of the sidebar", () => {
    const paths = SIDEBAR_NAV_GROUPS.flatMap((group) => group.items);
    expect(paths.some((item) => item.to === "/tasks")).toBe(false);
  });
});
