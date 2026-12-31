import type { CSSProperties } from "react";
import { Link } from "react-router";
import { MOBILE_NAV_ITEMS } from "../layout/mobileNavItems";

/** One line on what each module is for. */
const DESCRIPTIONS: Record<string, string> = {
  "/my-day": "Your tasks and reviews today",
  "/calendar": "Follow-ups, deadlines and meetings",
  "/deals": "Enquiries and the sales pipeline",
  "/projects": "Jobs from site visit to handover",
  "/quotes": "Quotations on company letterhead",
  "/invoices": "Proforma and tax invoices, payments",
  "/messages": "Team and project conversations",
  "/feed": "Company news and appreciation",
  "/meetings": "Video meetings with guests",
  "/companies": "Client organisations",
  "/contacts": "People at your clients",
  "/performance": "Team activity and results",
  "/portals": "Authority portal directory",
  "/files": "Shared company documents",
};

/** Modules that are not shortcuts here: the dashboard itself, phone-only pages. */
const HIDDEN = new Set(["/", "/tasks"]);

/** Every module as a tile, so people find their way in one click. */
export function ModuleGrid() {
  const modules = MOBILE_NAV_ITEMS.filter((item) => !HIDDEN.has(item.to));
  return (
    <section aria-labelledby="dashboard-modules" className="space-y-3">
      <div>
        <h2
          id="dashboard-modules"
          className="text-base font-bold tracking-tight"
        >
          Modules
        </h2>
        <p className="text-xs text-muted-foreground">
          Everything in Connect, one click away.
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {modules.map(({ to, label, icon: Icon }, index) => (
          <li
            key={to}
            className="ui-rise"
            style={{ "--i": index } as CSSProperties}
          >
            <Link
              to={to}
              className="module-tile group relative flex h-full flex-col gap-3 overflow-hidden rounded-xl border border-border/60 bg-card p-4 no-underline transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex size-10 items-center justify-center rounded-xl border border-border/60 bg-muted/40 text-foreground transition-colors duration-200 group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
                <Icon className="size-5" />
              </span>
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold text-foreground">
                  {label}
                </span>
                <span className="block text-xs leading-snug text-muted-foreground">
                  {DESCRIPTIONS[to] ?? "Open module"}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="absolute inset-x-4 bottom-0 h-0.5 origin-left scale-x-0 rounded-full bg-primary transition-transform duration-300 group-hover:scale-x-100"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
