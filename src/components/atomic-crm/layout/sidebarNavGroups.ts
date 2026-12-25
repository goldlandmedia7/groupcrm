import { MOBILE_NAV_ITEMS, type MobileNavItem } from "./mobileNavItems";

export interface SidebarNavGroup {
  label: string;
  items: readonly MobileNavItem[];
}

/** Module paths per sidebar section, in display order. */
const GROUP_PATHS: { label: string; paths: string[] }[] = [
  { label: "Workspace", paths: ["/", "/my-day", "/calendar", "/files"] },
  {
    label: "Sales",
    paths: ["/deals", "/quotes", "/invoices", "/contacts", "/companies"],
  },
  { label: "Delivery", paths: ["/projects", "/portals"] },
  { label: "Communication", paths: ["/messages", "/meetings", "/feed"] },
  { label: "Insights", paths: ["/performance"] },
];

/** Phone-only pages: on tablet and desktop, tasks are managed in My Day. */
const PHONE_ONLY_PATHS = new Set(["/tasks"]);

/**
 * The sidebar lists the same modules as the phone menu (MOBILE_NAV_ITEMS),
 * grouped, except phone-only pages. A module missing from GROUP_PATHS still shows, under "Other".
 */
export const SIDEBAR_NAV_GROUPS: readonly SidebarNavGroup[] = (() => {
  const byPath = new Map(MOBILE_NAV_ITEMS.map((item) => [item.to, item]));
  const groups = GROUP_PATHS.map(({ label, paths }) => ({
    label,
    items: paths.flatMap((path) => byPath.get(path) ?? []),
  }));
  const grouped = new Set(GROUP_PATHS.flatMap(({ paths }) => paths));
  const others = MOBILE_NAV_ITEMS.filter(
    (item) => !grouped.has(item.to) && !PHONE_ONLY_PATHS.has(item.to),
  );
  return others.length > 0
    ? [...groups, { label: "Other", items: others }]
    : groups;
})();
