import { ChevronLeft } from "lucide-react";
import { type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import { GlobalSearchButton } from "../search/GlobalSearchButton";
import { NotificationBell } from "../work/NotificationBell";
import { CallButton } from "../calls/CallButton";
import { useMobileShell } from "./MobileShellContext";
import { getMobilePageTitle, isNestedRoute } from "./mobileNavItems";

const BAR_CLASS =
  "fixed inset-x-0 top-0 z-40 box-border flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full items-center justify-between gap-2 border-b border-border/40 bg-secondary px-3 pt-[env(safe-area-inset-top)] sm:px-4";

// Page content (title, back button, filters) sits in a flexible area that
// shrinks and truncates, so the actions on the right always stay visible.
const PAGE_AREA_CLASS =
  "flex min-w-0 flex-1 items-center gap-2 overflow-hidden [&>*]:shrink-0 [&>div]:min-w-0 [&>div]:shrink";

const HeaderActions = () => (
  <div className="flex shrink-0 items-center gap-0.5">
    <GlobalSearchButton variant="icon" />
    <CallButton />
    <NotificationBell />
  </div>
);

// Shown when the current page does not render its own <MobileHeader>.
const DefaultPageHeading = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const title = getMobilePageTitle(pathname);
  return (
    <div className="hidden min-w-0 flex-1 items-center gap-1 peer-empty:flex">
      {isNestedRoute(pathname) ? (
        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)}
          className="-ml-2 flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-full hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="size-6" />
        </button>
      ) : null}
      {title ? (
        <span className="truncate text-xl font-semibold">{title}</span>
      ) : null}
    </div>
  );
};

/**
 * The one top bar of the mobile layout. A page's <MobileHeader> renders into
 * `slotRef`; while that slot is empty the route's default heading shows.
 */
export const MobileTopBar = ({
  slotRef,
}: {
  slotRef: (element: HTMLDivElement | null) => void;
}) => (
  <header className={BAR_CLASS}>
    <div className={PAGE_AREA_CLASS}>
      <div ref={slotRef} className={`peer ${PAGE_AREA_CLASS} empty:hidden`} />
      <DefaultPageHeading />
    </div>
    <HeaderActions />
  </header>
);

// Pages put their own title, back button or filters in the mobile top bar.
const MobileHeader = ({ children }: { children: ReactNode }) => {
  const shell = useMobileShell();
  if (shell) {
    return shell.headerSlot ? createPortal(children, shell.headerSlot) : null;
  }
  return (
    <header className={BAR_CLASS}>
      <div className={PAGE_AREA_CLASS}>{children}</div>
      <HeaderActions />
    </header>
  );
};

export default MobileHeader;
