import {
  FileText,
  Import,
  Settings,
  User,
  Users,
  ChevronDown,
  MessageSquare,
  Megaphone,
  Video,
  Building2,
  Activity,
  ShieldCheck,
  Keyboard,
  KeyRound,
  Menu,
} from "lucide-react";
import { CanAccess, useTranslate, useUserMenu } from "ra-core";
import { Link, matchPath, useLocation } from "react-router";
import { RefreshButton } from "@/components/admin/refresh-button";
import { ThemeModeToggle } from "@/components/admin/theme-mode-toggle";
import { UserMenu } from "@/components/admin/user-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CompanySwitcher } from "./CompanySwitcher";
import { WorktimeTrackerWidget } from "./WorktimeTrackerWidget";

import { useConfigurationContext } from "../root/ConfigurationContext";
import { ImportPage } from "../misc/ImportPage";
import { ChangelogPage } from "../misc/ChangelogPage";
import { GlobalSearchButton } from "../search/GlobalSearchButton";
import { NotificationBell } from "../work/NotificationBell";
import { CallButton } from "../calls/CallButton";
import { useUnreadMessageCount } from "../messenger/useUnreadMessageCount";
import { useWorkContext } from "../work/useWorkData";
import { UnreadBadge } from "./UnreadBadge";
import { MOBILE_NAV_ITEMS, isNavItemActive } from "./mobileNavItems";

const Header = () => {
  const { darkModeLogo, lightModeLogo, title } = useConfigurationContext();
  const location = useLocation();
  const translate = useTranslate();
  const { userId } = useWorkContext();
  const unreadMessages = useUnreadMessageCount(userId);

  let currentPath: string | boolean = "/";
  if (matchPath("/", location.pathname)) {
    currentPath = "/";
  } else if (matchPath("/my-day/*", location.pathname)) {
    currentPath = "/my-day";
  } else if (matchPath("/deals/*", location.pathname)) {
    currentPath = "/deals";
  } else if (matchPath("/projects/*", location.pathname)) {
    currentPath = "/projects";
  } else if (matchPath("/quotes/*", location.pathname)) {
    currentPath = "/quotes";
  } else if (matchPath("/invoices/*", location.pathname)) {
    currentPath = "/invoices";
  } else if (matchPath("/feed/*", location.pathname)) {
    currentPath = "/feed";
  } else if (matchPath("/meetings/*", location.pathname)) {
    currentPath = "/meetings";
  } else if (matchPath("/messages/*", location.pathname)) {
    currentPath = "/messages";
  } else if (matchPath("/companies/*", location.pathname)) {
    currentPath = "/companies";
  } else if (matchPath("/contacts/*", location.pathname)) {
    currentPath = "/contacts";
  } else if (matchPath("/performance/*", location.pathname)) {
    currentPath = "/performance";
  } else if (matchPath("/portals/*", location.pathname)) {
    currentPath = "/portals";
  } else {
    currentPath = false;
  }

  const moreTabs = [
    {
      label: "Messages",
      to: "/messages",
      match: "/messages",
      icon: MessageSquare,
      resource: "messages",
    },
    {
      label: "Feed",
      to: "/feed",
      match: "/feed",
      icon: Megaphone,
      resource: "feed_posts",
    },
    {
      label: "Meetings",
      to: "/meetings",
      match: "/meetings",
      icon: Video,
      resource: "meetings",
    },
    {
      label: translate("resources.companies.name", { smart_count: 2 }),
      to: "/companies",
      match: "/companies",
      icon: Building2,
      resource: "companies",
    },
    {
      label: translate("resources.contacts.name", { smart_count: 2 }),
      to: "/contacts",
      match: "/contacts",
      icon: Users,
      resource: "contacts",
    },
    {
      label: "Performance",
      to: "/performance",
      match: "/performance",
      icon: Activity,
      resource: "performance",
    },
    {
      label: "Portals",
      to: "/portals",
      match: "/portals",
      icon: ShieldCheck,
      resource: "portals",
    },
  ];

  const activeMoreItem = moreTabs.find((item) => currentPath === item.match);
  const isMoreActive = Boolean(activeMoreItem);

  return (
    <>
      <nav className="grow w-full">
        <header className="bg-secondary border-b border-border/40 w-full relative z-40">
          <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-4">
            <div className="flex justify-between items-center h-14 gap-3">
              <Link
                to="/"
                className="flex items-center gap-2 text-secondary-foreground no-underline shrink-0"
              >
                <img
                  className="[.light_&]:hidden h-6 w-auto shrink-0"
                  src={darkModeLogo}
                  alt={title}
                />
                <img
                  className="[.dark_&]:hidden h-6 w-auto shrink-0"
                  src={lightModeLogo}
                  alt={title}
                />
                <h1 className="text-base sm:text-lg font-bold shrink-0 hidden xl:inline-block tracking-tight">
                  {title}
                </h1>
              </Link>

              <div className="flex-1 flex justify-start lg:justify-center min-w-0 px-1">
                {/* Tablets: the tabs do not fit next to the actions, so every
                    module is listed in one menu instead. */}
                <TabletNavigationMenu />
                <nav className="hidden lg:flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar py-0.5">
                  <NavigationTab
                    label={translate("ra.page.dashboard")}
                    to="/"
                    isActive={currentPath === "/"}
                  />
                  <NavigationTab
                    label="My Day"
                    to="/my-day"
                    isActive={currentPath === "/my-day"}
                  />
                  {[
                    {
                      resource: "deals",
                      label: translate("resources.deals.name", {
                        smart_count: 2,
                      }),
                      to: "/deals",
                    },
                    {
                      resource: "projects",
                      label: "Projects",
                      to: "/projects",
                    },
                    { resource: "quotes", label: "Quotes", to: "/quotes" },
                    {
                      resource: "invoices",
                      label: "Invoices",
                      to: "/invoices",
                    },
                  ].map((tab) => (
                    <NavigationTab
                      key={tab.to}
                      label={tab.label}
                      to={tab.to}
                      isActive={currentPath === tab.to}
                    />
                  ))}

                  {/* Responsive More Dropdown for Secondary Modules */}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      className={`px-2 sm:px-2.5 py-1.5 text-xs xl:px-3 xl:py-2 xl:text-sm font-medium transition-colors border-b-2 flex items-center gap-1 cursor-pointer focus:outline-none whitespace-nowrap shrink-0 ${
                        isMoreActive
                          ? "text-secondary-foreground border-secondary-foreground font-semibold"
                          : "text-secondary-foreground/70 border-transparent hover:text-secondary-foreground/80"
                      }`}
                    >
                      <span>More</span>
                      {unreadMessages > 0 && (
                        <UnreadBadge count={unreadMessages} />
                      )}
                      <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      sideOffset={8}
                      className="w-48 p-1 z-50"
                    >
                      {moreTabs.map((item) => {
                        const Icon = item.icon;
                        const isItemActive = currentPath === item.match;
                        return (
                          <DropdownMenuItem
                            key={item.to}
                            className={`cursor-pointer rounded-md ${
                              isItemActive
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
                            {item.to === "/messages" && unreadMessages > 0 && (
                              <UnreadBadge
                                count={unreadMessages}
                                className="ms-auto"
                              />
                            )}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </nav>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <WorktimeTrackerWidget />
                <div className="hidden 2xl:block">
                  <GlobalSearchButton />
                </div>
                <div className="2xl:hidden">
                  <GlobalSearchButton variant="icon" />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("groupcrm:open-shortcuts"),
                    )
                  }
                  className="hidden xl:inline-flex p-1.5 sm:p-2 rounded-lg text-secondary-foreground/70 hover:text-secondary-foreground hover:bg-secondary/60 transition-colors focus:outline-none"
                  title="Keyboard Shortcuts (?)"
                  aria-label="Keyboard shortcuts"
                >
                  <Keyboard className="w-4 h-4" />
                </button>
                <CallButton />
                <NotificationBell />
                <ThemeModeToggle />
                <div className="hidden xl:block">
                  <RefreshButton />
                </div>
                <CompanySwitcher />
                <UserMenu>
                  <ProfileMenu />
                  <CanAccess resource="users" action="manage">
                    <UsersMenu />
                  </CanAccess>
                  <CanAccess resource="configuration" action="edit">
                    <SettingsMenu />
                    <ImportFromJsonMenuItem />
                  </CanAccess>
                  <RequestAccessMenu />
                  <ChangelogMenuItem />
                </UserMenu>
              </div>
            </div>
          </div>
        </header>
      </nav>
    </>
  );
};

const TabletNavigationMenu = () => {
  const { pathname } = useLocation();
  const active = MOBILE_NAV_ITEMS.find((item) =>
    isNavItemActive(item.to, pathname),
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Open navigation menu"
        className="lg:hidden flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-secondary-foreground hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      >
        <Menu className="size-5 shrink-0" />
        <span className="truncate">{active?.label ?? "Menu"}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={8}
        className="z-50 w-56 max-h-[calc(100dvh-5rem)] overflow-y-auto p-1"
      >
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item === active;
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
                  className="flex items-center gap-2.5 w-full px-2.5 py-2 text-sm"
                />
              }
            >
              <Icon className="size-4 text-muted-foreground shrink-0" />
              <span>{item.label}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const NavigationTab = ({
  label,
  to,
  isActive,
}: {
  label: string;
  to: string;
  isActive: boolean;
}) => (
  <Link
    to={to}
    className={`px-2 sm:px-2.5 py-1.5 text-xs xl:px-3 xl:py-2 xl:text-sm font-medium transition-colors border-b-2 whitespace-nowrap shrink-0 ${
      isActive
        ? "text-secondary-foreground border-secondary-foreground font-semibold"
        : "text-secondary-foreground/70 border-transparent hover:text-secondary-foreground/80"
    }`}
  >
    {label}
  </Link>
);

const UsersMenu = () => {
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<UsersMenu> must be used inside <UserMenu?");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/users-access" className="flex items-center gap-2" />}
    >
      <Users />
      User access
    </DropdownMenuItem>
  );
};

const RequestAccessMenu = () => {
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<RequestAccessMenu> must be used inside <UserMenu>");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/request-access" className="flex items-center gap-2" />}
    >
      <KeyRound />
      Request access
    </DropdownMenuItem>
  );
};

const ProfileMenu = () => {
  const translate = useTranslate();
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<ProfileMenu> must be used inside <UserMenu?");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/profile" className="flex items-center gap-2" />}
    >
      <User />
      {translate("crm.profile.title")}
    </DropdownMenuItem>
  );
};

const SettingsMenu = () => {
  const translate = useTranslate();
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<SettingsMenu> must be used inside <UserMenu>");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/settings" className="flex items-center gap-2" />}
    >
      <Settings />
      {translate("crm.settings.title")}
    </DropdownMenuItem>
  );
};

const ImportFromJsonMenuItem = () => {
  const translate = useTranslate();
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<ImportFromJsonMenuItem> must be used inside <UserMenu>");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to={ImportPage.path} className="flex items-center gap-2" />}
    >
      <Import />
      {translate("crm.header.import_data")}
    </DropdownMenuItem>
  );
};

const ChangelogMenuItem = () => {
  const translate = useTranslate();
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<ChangelogMenuItem> must be used inside <UserMenu>");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={
        <Link to={ChangelogPage.path} className="flex items-center gap-2" />
      }
    >
      <FileText />
      {translate("crm.changelog.title")}
    </DropdownMenuItem>
  );
};
export default Header;
