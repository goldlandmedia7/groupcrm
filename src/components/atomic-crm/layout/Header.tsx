import {
  FileText,
  Import,
  Settings,
  User,
  Users,
  KeyRound,
} from "lucide-react";
import { CanAccess, useTranslate, useUserMenu } from "ra-core";
import { Link, useLocation } from "react-router";
import { RefreshButton } from "@/components/admin/refresh-button";
import { ThemeModeToggle } from "@/components/admin/theme-mode-toggle";
import { UserMenu } from "@/components/admin/user-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { CompanySwitcher } from "./CompanySwitcher";
import { WorktimeTrackerWidget } from "./WorktimeTrackerWidget";

import { ImportPage } from "../misc/ImportPage";
import { ChangelogPage } from "../misc/ChangelogPage";
import { GlobalSearchButton } from "../search/GlobalSearchButton";
import { NotificationBell } from "../work/NotificationBell";
import { CallButton } from "../calls/CallButton";
import { getMobilePageTitle } from "./mobileNavItems";

/**
 * Top bar for tablet and desktop. Navigation lives in the left sidebar
 * (AppSidebar); this bar shows where you are and the everyday actions.
 */
const Header = () => {
  const { pathname } = useLocation();
  const pageTitle = getMobilePageTitle(pathname);

  return (
    <header className="sticky top-0 bg-secondary border-b border-border/40 w-full z-40">
      <div className="flex justify-between items-center h-14 gap-3 px-3 sm:px-4">
        <h1 className="min-w-0 truncate text-base font-semibold tracking-tight text-secondary-foreground">
          {pageTitle}
        </h1>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <WorktimeTrackerWidget />
          <div className="hidden 2xl:block">
            <GlobalSearchButton />
          </div>
          <div className="2xl:hidden">
            <GlobalSearchButton variant="icon" />
          </div>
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
    </header>
  );
};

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
