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
    <header className="fixed top-0 left-0 right-0 z-40 bg-secondary border-b border-border/40 h-14 px-4 w-full flex justify-between items-center">
      {children}
      <div className="flex items-center gap-1">
        <GlobalSearchButton variant="icon" />
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Open navigation menu"
            className="p-2 rounded-lg text-secondary-foreground/80 hover:text-secondary-foreground hover:bg-secondary/60 transition-colors focus:outline-none cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={8}
            className="w-52 p-1 z-50 max-h-[75vh] overflow-y-auto"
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
