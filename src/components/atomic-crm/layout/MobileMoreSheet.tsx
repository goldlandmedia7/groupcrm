import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ThemeModeToggle } from "@/components/admin/theme-mode-toggle";
import { cn } from "@/lib/utils";
import {
  FileText,
  KeyRound,
  LogOut,
  Settings,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import { CanAccess, useLogout } from "ra-core";
import { Link, useLocation } from "react-router";
import { CompanySwitcher } from "./CompanySwitcher";
import { MOBILE_NAV_ITEMS, isNavItemActive } from "./mobileNavItems";

interface MobileMoreSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * The full mobile menu: every module, the operating-company switcher, theme,
 * account pages and log out. Available to every user; admin-only links stay
 * behind the same permission checks as on desktop.
 */
export const MobileMoreSheet = ({
  open,
  onOpenChange,
}: MobileMoreSheetProps) => {
  const { pathname } = useLocation();
  const logout = useLogout();
  const close = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[85dvh] gap-0 overflow-y-auto overscroll-contain rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <SheetHeader className="pb-2">
          <SheetTitle className="text-lg">Menu</SheetTitle>
          <SheetDescription className="sr-only">
            All modules and account options
          </SheetDescription>
        </SheetHeader>

        <div className="flex items-center justify-between gap-2 px-4 pb-3">
          <CompanySwitcher />
          <ThemeModeToggle className="inline-flex size-11" />
        </div>

        <nav aria-label="All modules" className="px-3">
          <ul className="grid grid-cols-3 gap-2 min-[400px]:grid-cols-4">
            {MOBILE_NAV_ITEMS.map((item) => {
              const isActive = isNavItemActive(item.to, pathname);
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={close}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex h-20 flex-col items-center justify-center gap-1.5 rounded-xl border px-1 text-center text-xs font-medium transition-colors",
                      isActive
                        ? "border-primary/30 bg-primary/10 text-primary"
                        : "border-border/60 hover:bg-muted",
                    )}
                  >
                    <Icon className="size-6" />
                    <span className="line-clamp-1">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <ul className="mt-4 border-t px-3 pt-2">
          <AccountLink
            to="/profile"
            icon={User}
            label="Profile"
            onClick={close}
          />
          <CanAccess resource="users" action="manage">
            <AccountLink
              to="/users-access"
              icon={Users}
              label="Users & access"
              onClick={close}
            />
          </CanAccess>
          <CanAccess resource="configuration" action="edit">
            <AccountLink
              to="/settings"
              icon={Settings}
              label="Settings"
              onClick={close}
            />
          </CanAccess>
          <AccountLink
            to="/request-access"
            icon={KeyRound}
            label="Request access"
            onClick={close}
          />
          <AccountLink
            to="/changelog"
            icon={FileText}
            label="Changelog"
            onClick={close}
          />
          <li>
            <button
              type="button"
              onClick={() => {
                close();
                logout();
              }}
              className="flex h-12 w-full items-center gap-3 rounded-lg px-3 text-base text-destructive hover:bg-destructive/10"
            >
              <LogOut className="size-5" />
              Log out
            </button>
          </li>
        </ul>
      </SheetContent>
    </Sheet>
  );
};

const AccountLink = ({
  to,
  icon: Icon,
  label,
  onClick,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) => (
  <li>
    <Link
      to={to}
      onClick={onClick}
      className="flex h-12 items-center gap-3 rounded-lg px-3 text-base hover:bg-muted"
    >
      <Icon className="size-5 text-muted-foreground" />
      {label}
    </Link>
  </li>
);
