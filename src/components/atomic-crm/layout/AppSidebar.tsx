import { useEffect } from "react";
import { Link, useLocation } from "react-router";
import { Keyboard, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useUnreadMessageCount } from "../messenger/useUnreadMessageCount";
import { useConfigurationContext } from "../root/ConfigurationContext";
import { useWorkContext } from "../work/useWorkData";
import { UnreadBadge } from "./UnreadBadge";
import { isNavItemActive } from "./mobileNavItems";
import { SIDEBAR_NAV_GROUPS } from "./sidebarNavGroups";

/** Single-key shortcut, like the app's other ones ("t", "g d"). */
export const SIDEBAR_TOGGLE_KEY = "[";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/** "[" collapses or expands the sidebar, except while typing. */
const useToggleShortcut = (toggle: () => void) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== SIDEBAR_TOGGLE_KEY ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isTyping(event.target)
      ) {
        return;
      }
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);
};

const SidebarToggleButton = () => {
  const { state, toggleSidebar } = useSidebar();
  const isExpanded = state === "expanded";
  const label = isExpanded ? "Collapse sidebar" : "Expand sidebar";
  const Icon = isExpanded ? PanelLeftClose : PanelLeftOpen;
  return (
    <SidebarMenuButton
      onClick={toggleSidebar}
      aria-label={label}
      aria-expanded={isExpanded}
      tooltip={`${label} ( ${SIDEBAR_TOGGLE_KEY} )`}
      title={`${label} (${SIDEBAR_TOGGLE_KEY})`}
      className="text-sidebar-foreground/70"
    >
      <Icon />
      <span>{label}</span>
    </SidebarMenuButton>
  );
};

/**
 * Left navigation for tablet and desktop: every module with its icon,
 * grouped by area. Expanded it shows names; collapsed it is an icon rail with
 * the names as tooltips. The choice is remembered per browser.
 */
export const AppSidebar = () => {
  const { pathname } = useLocation();
  const { userId } = useWorkContext();
  const unreadMessages = useUnreadMessageCount(userId);
  const { darkModeLogo, lightModeLogo, title } = useConfigurationContext();
  const { toggleSidebar } = useSidebar();
  useToggleShortcut(toggleSidebar);

  return (
    <Sidebar collapsible="icon">
      {/* "contents" keeps the sidebar's column layout while giving screen
          readers a navigation landmark. */}
      <nav aria-label="Main navigation" className="contents">
        <SidebarHeader className="gap-1">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                tooltip={title}
                render={<Link to="/" aria-label={`${title} home`} />}
              >
                <img
                  className="[.light_&]:hidden size-6 shrink-0 object-contain"
                  src={darkModeLogo}
                  alt=""
                />
                <img
                  className="[.dark_&]:hidden size-6 shrink-0 object-contain"
                  src={lightModeLogo}
                  alt=""
                />
                <span className="truncate text-base font-bold tracking-tight">
                  {title}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarToggleButton />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          {SIDEBAR_NAV_GROUPS.map((group) => (
            <SidebarGroup key={group.label} className="py-1">
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = isNavItemActive(item.to, pathname);
                    return (
                      <SidebarMenuItem key={item.to}>
                        <SidebarMenuButton
                          isActive={isActive}
                          tooltip={item.label}
                          render={
                            <Link
                              to={item.to}
                              aria-current={isActive ? "page" : undefined}
                            />
                          }
                        >
                          <Icon />
                          <span>{item.label}</span>
                          {item.to === "/messages" && unreadMessages > 0 && (
                            <UnreadBadge
                              count={unreadMessages}
                              className="ms-auto group-data-[collapsible=icon]:hidden"
                            />
                          )}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Keyboard shortcuts ( ? )"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent("groupcrm:open-shortcuts"),
                  )
                }
                className="text-sidebar-foreground/70"
              >
                <Keyboard />
                <span>Keyboard shortcuts</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </nav>
      <SidebarRail />
    </Sidebar>
  );
};
