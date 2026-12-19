import {
  Activity,
  Briefcase,
  Building2,
  CalendarCheck,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  Megaphone,
  Menu,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import { Link, useLocation } from "react-router";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GlobalSearchButton } from "../search/GlobalSearchButton";
import { NotificationBell } from "../work/NotificationBell";
import { CallButton } from "../calls/CallButton";

const MOBILE_NAV_ITEMS = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard },
  { label: "My Day", to: "/my-day", icon: CalendarCheck },
  { label: "Deals", to: "/deals", icon: Briefcase },
  { label: "Projects", to: "/projects", icon: FolderKanban },
  { label: "Quotes", to: "/quotes", icon: FileSpreadsheet },
  { label: "Invoices", to: "/invoices", icon: Receipt },
  { label: "Messages", to: "/messages", icon: MessageSquare },
  { label: "Feed", to: "/feed", icon: Megaphone },
  { label: "Meetings", to: "/meetings", icon: Video },
  { label: "Companies", to: "/companies", icon: Building2 },
  { label: "Contacts", to: "/contacts", icon: Users },
  { label: "Performance", to: "/performance", icon: Activity },
  { label: "Portals", to: "/portals", icon: ShieldCheck },
];

// The search and full navigation menu live here so every module is reachable on mobile.
const MobileHeader = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();

  return (
    <header className="fixed inset-x-0 top-0 z-40 box-border flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full items-center justify-between gap-2 border-b border-border/40 bg-secondary px-3 pt-[env(safe-area-inset-top)] sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden [&>*]:shrink-0 [&>div]:min-w-0 [&>div]:shrink">
        {children}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <GlobalSearchButton variant="icon" />
        <CallButton />
        <NotificationBell />
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Open navigation menu"
            className="flex size-11 items-center justify-center rounded-lg text-secondary-foreground/80 transition-colors hover:bg-secondary/60 hover:text-secondary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={8}
            className="z-50 max-h-[calc(100dvh-5rem-env(safe-area-inset-top))] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain p-1"
          >
            {MOBILE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.to === "/"
                  ? location.pathname === "/"
                  : location.pathname.startsWith(item.to);
              return (
                <DropdownMenuItem
                  key={item.to}
                  className={`cursor-pointer rounded-md ${
                    isActive
                      ? "bg-primary/10 text-primary font-bold"
                      : "text-foreground hover:bg-muted"
                  }`}
                  render={
                    <Link
                      to={item.to}
                      className="flex items-center gap-2.5 w-full px-2.5 py-2 text-xs"
                    />
                  }
                >
                  <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span>{item.label}</span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
};

export default MobileHeader;
