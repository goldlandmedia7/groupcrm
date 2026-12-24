import {
  Activity,
  Building2,
  CalendarCheck,
  CalendarDays,
  FileSpreadsheet,
  FolderKanban,
  HardDrive,
  LayoutDashboard,
  ListTodo,
  Megaphone,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Target,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";
import { matchPath } from "react-router";

export interface MobileNavItem {
  label: string;
  to: string;
  icon: LucideIcon;
}

// Every module reachable on a phone. The order mirrors the desktop header:
// primary work first, then the "More" modules.
export const MOBILE_NAV_ITEMS: readonly MobileNavItem[] = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard },
  { label: "My Day", to: "/my-day", icon: CalendarCheck },
  { label: "Calendar", to: "/calendar", icon: CalendarDays },
  // The deals resource is presented as "Leads" throughout the app.
  { label: "Leads", to: "/deals", icon: Target },
  { label: "Projects", to: "/projects", icon: FolderKanban },
  { label: "Quotes", to: "/quotes", icon: FileSpreadsheet },
  { label: "Invoices", to: "/invoices", icon: Receipt },
  { label: "Tasks", to: "/tasks", icon: ListTodo },
  { label: "Messages", to: "/messages", icon: MessageSquare },
  { label: "Feed", to: "/feed", icon: Megaphone },
  { label: "Meetings", to: "/meetings", icon: Video },
  { label: "Companies", to: "/companies", icon: Building2 },
  { label: "Contacts", to: "/contacts", icon: Users },
  { label: "Performance", to: "/performance", icon: Activity },
  { label: "Portals", to: "/portals", icon: ShieldCheck },
  { label: "Company Drive", to: "/files", icon: HardDrive },
];

// Titles for account pages that are not modules but still need a header title.
const EXTRA_TITLES: Record<string, string> = {
  "/profile": "Profile",
  "/settings": "Settings",
  "/users-access": "Users & access",
  "/request-access": "Request access",
  "/import": "Import data",
  "/changelog": "Changelog",
};

export const isNavItemActive = (to: string, pathname: string): boolean =>
  to === "/" ? pathname === "/" : !!matchPath(`${to}/*`, pathname);

export const findNavItem = (pathname: string): MobileNavItem | undefined =>
  MOBILE_NAV_ITEMS.find((item) => isNavItemActive(item.to, pathname));

export const getMobilePageTitle = (pathname: string): string | undefined => {
  const item = findNavItem(pathname);
  if (item) return item.label;
  const extra = Object.keys(EXTRA_TITLES).find((path) =>
    matchPath(`${path}/*`, pathname),
  );
  return extra ? EXTRA_TITLES[extra] : undefined;
};

// A route deeper than its section root (e.g. /deals/12/show) gets a back button.
export const isNestedRoute = (pathname: string): boolean =>
  pathname.split("/").filter(Boolean).length > 1;
