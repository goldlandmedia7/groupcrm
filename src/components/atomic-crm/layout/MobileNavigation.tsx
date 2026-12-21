import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  CalendarCheck,
  Home,
  ListTodo,
  Menu,
  MessageSquare,
  Plus,
  StickyNote,
  UserPlus,
} from "lucide-react";
import { useTranslate } from "ra-core";
import { Link, useLocation, useMatch } from "react-router";
import { ContactCreateSheet } from "../contacts/ContactCreateSheet";
import { useState } from "react";
import { NoteCreateSheet } from "../notes/NoteCreateSheet";
import { TaskCreateSheet } from "../tasks/TaskCreateSheet";
import { MobileMoreSheet } from "./MobileMoreSheet";
import { useUnreadMessageCount } from "../messenger/useUnreadMessageCount";
import { useWorkContext } from "../work/useWorkData";
import { UnreadBadge } from "./UnreadBadge";
import { isNavItemActive } from "./mobileNavItems";

export const MobileNavigation = () => {
  const { pathname } = useLocation();
  const translate = useTranslate();
  const [moreOpen, setMoreOpen] = useState(false);
  const { userId } = useWorkContext();
  const unreadMessages = useUnreadMessageCount(userId);
  const isActive = (to: string) => isNavItemActive(to, pathname);
  // "More" is highlighted when the current page is not one of the tabs.
  const isMoreActive =
    !["/", "/my-day", "/messages"].some(isActive) || moreOpen;

  // Check if the app is running as a PWA (standalone mode)
  const isPwa = window.matchMedia("(display-mode: standalone)").matches;
  // Check if it's iOS on the web
  const isWebiOS = /iPad|iPod|iPhone/.test(window.navigator.userAgent);

  return (
    <nav
      aria-label={translate("crm.navigation.label")}
      className="fixed inset-x-0 bottom-0 z-50 box-border min-h-14 border-t border-border/50 bg-secondary pb-[env(safe-area-inset-bottom)]"
      style={{
        paddingBottom:
          isPwa && isWebiOS
            ? "max(env(safe-area-inset-bottom), 12px)"
            : undefined,
      }}
    >
      <div className="mx-auto flex h-14 max-w-md items-center justify-around px-2">
        <NavigationButton
          href="/"
          Icon={Home}
          label={translate("ra.page.dashboard")}
          isActive={isActive("/")}
        />
        <NavigationButton
          href="/my-day"
          Icon={CalendarCheck}
          label="My Day"
          isActive={isActive("/my-day")}
        />
        <CreateButton />
        <NavigationButton
          href="/messages"
          Icon={MessageSquare}
          label="Messages"
          isActive={isActive("/messages")}
          badge={unreadMessages}
        />
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className={cn(
            buttonVariants({ variant: "ghost" }),
            "flex h-14 min-w-0 flex-1 flex-col gap-1 rounded-md px-1 py-2",
            isMoreActive ? null : "text-muted-foreground",
          )}
        >
          <Menu className="size-6" />
          <span className="text-[0.6rem] font-medium">More</span>
        </button>
      </div>
      <MobileMoreSheet open={moreOpen} onOpenChange={setMoreOpen} />
    </nav>
  );
};

const NavigationButton = ({
  href,
  Icon,
  label,
  isActive,
  badge = 0,
}: {
  href: string;
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  label: string;
  isActive: boolean;
  badge?: number;
}) => (
  <Link
    to={href}
    className={cn(
      buttonVariants({ variant: "ghost" }),
      "flex h-14 min-w-0 flex-1 flex-col gap-1 rounded-md px-1 py-2",
      isActive ? null : "text-muted-foreground",
    )}
  >
    <span className="relative">
      <Icon className="size-6" />
      {badge > 0 && (
        <UnreadBadge count={badge} className="absolute -end-2.5 -top-1.5" />
      )}
    </span>
    <span className="text-[0.6rem] font-medium">{label}</span>
  </Link>
);

const CreateButton = () => {
  const translate = useTranslate();
  const contact_id = useMatch("/contacts/:id/*")?.params.id;
  const [contactCreateOpen, setContactCreateOpen] = useState(false);
  const [noteCreateOpen, setNoteCreateOpen] = useState(false);
  const [taskCreateOpen, setTaskCreateOpen] = useState(false);

  return (
    <>
      <ContactCreateSheet
        open={contactCreateOpen}
        onOpenChange={setContactCreateOpen}
      />
      <NoteCreateSheet
        open={noteCreateOpen}
        onOpenChange={setNoteCreateOpen}
        contact_id={contact_id}
      />
      <TaskCreateSheet
        open={taskCreateOpen}
        onOpenChange={setTaskCreateOpen}
        contact_id={contact_id}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="default"
              size="icon"
              className="-mt-5 size-14 shrink-0 rounded-full shadow-lg"
              aria-label={translate("ra.action.create")}
            />
          }
        >
          <Plus className="size-10" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center">
          <DropdownMenuItem
            className="h-12 gap-3 px-4 text-base"
            onClick={() => {
              setContactCreateOpen(true);
            }}
          >
            <UserPlus className="size-5" />
            {translate("resources.contacts.forcedCaseName")}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="h-12 gap-3 px-4 text-base"
            onClick={() => {
              setNoteCreateOpen(true);
            }}
          >
            <StickyNote className="size-5" />
            {translate("resources.notes.forcedCaseName")}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="h-12 gap-3 px-4 text-base"
            onClick={() => {
              setTaskCreateOpen(true);
            }}
          >
            <ListTodo className="size-5" />
            {translate("resources.tasks.forcedCaseName")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
};
