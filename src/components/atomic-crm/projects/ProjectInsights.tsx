import { useMemo, useState } from "react";
import { AlertTriangle, CalendarX, Clock, Landmark, UserX } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Project } from "../types";
import { CountUp } from "../misc/CountUp";
import type { StatusMotion } from "../misc/StatusBadge";
import {
  pendingByAuthority,
  watchCounts,
  WATCH_ITEMS,
  type ProjectFocus,
  type WatchId,
} from "./projectFocus";

/** Authorities shown before "Show all". */
const AUTHORITY_PREVIEW = 6;

const WATCH_STYLE: Record<
  WatchId,
  { icon: LucideIcon; tone: string; motion: StatusMotion }
> = {
  overdue: { icon: CalendarX, tone: "text-red-500", motion: "alert" },
  permit_expired: {
    icon: AlertTriangle,
    tone: "text-red-500",
    motion: "alert",
  },
  permit_expiring: { icon: Clock, tone: "text-amber-500", motion: "waiting" },
  no_lead: { icon: UserX, tone: "text-muted-foreground", motion: "none" },
};

const isSame = (a: ProjectFocus | null, b: ProjectFocus): boolean =>
  a !== null &&
  a.kind === b.kind &&
  (a.kind === "authority"
    ? a.authority === (b as { authority: string }).authority
    : a.id === (b as { id: WatchId }).id);

const rowClass = (selected: boolean) =>
  `group flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-start text-xs transition-colors cursor-pointer disabled:cursor-default disabled:opacity-50 ${
    selected ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted/50"
  }`;

interface ProjectInsightsProps {
  projects: Project[];
  focus: ProjectFocus | null;
  onFocus: (focus: ProjectFocus | null) => void;
}

/**
 * Where open projects are waiting (by authority) and what needs a decision
 * (watch list). Each row narrows the project list below it.
 */
export const ProjectInsights = ({
  projects,
  focus,
  onFocus,
}: ProjectInsightsProps) => {
  const [showAll, setShowAll] = useState(false);
  const authorities = useMemo(() => pendingByAuthority(projects), [projects]);
  const watch = useMemo(() => watchCounts(projects), [projects]);
  const highest = authorities[0]?.count ?? 0;
  const visible = showAll
    ? authorities
    : authorities.slice(0, AUTHORITY_PREVIEW);

  const toggle = (next: ProjectFocus) =>
    onFocus(isSame(focus, next) ? null : next);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      <section
        aria-labelledby="project-insights-authorities"
        className="rounded-lg border border-border bg-card p-4 lg:col-span-2"
      >
        <div className="mb-2 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
          <h2
            id="project-insights-authorities"
            className="flex items-center gap-1.5 text-sm font-semibold"
          >
            <Landmark className="h-4 w-4 text-muted-foreground" />
            Waiting on authorities
          </h2>
          <p className="text-xs text-muted-foreground">
            Open projects without the authority's completion
          </p>
        </div>
        {authorities.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            No open project is waiting on an authority.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {visible.map(({ authority, count }, index) => {
              const option: ProjectFocus = { kind: "authority", authority };
              const selected = isSame(focus, option);
              return (
                <li key={authority}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${authority}: ${count} open ${count === 1 ? "project" : "projects"} waiting`}
                    title={`${authority}: ${count} open ${count === 1 ? "project" : "projects"} waiting`}
                    onClick={() => toggle(option)}
                    className={rowClass(selected)}
                  >
                    <span className="w-28 shrink-0 truncate font-medium sm:w-36">
                      {authority}
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-2 flex-1 overflow-hidden rounded bg-muted"
                    >
                      <span
                        className="insight-bar block h-full rounded bg-primary transition-[width] duration-300"
                        style={{
                          width: `${(count / highest) * 100}%`,
                          animationDelay: `${index * 40}ms`,
                        }}
                      />
                    </span>
                    <span className="w-8 shrink-0 text-end font-semibold tabular-nums">
                      <CountUp value={count} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {authorities.length > AUTHORITY_PREVIEW && (
          <button
            type="button"
            onClick={() => setShowAll((value) => !value)}
            className="mt-2 text-xs font-medium text-primary hover:underline cursor-pointer"
          >
            {showAll
              ? "Show fewer"
              : `Show all ${authorities.length} authorities`}
          </button>
        )}
      </section>

      <section
        aria-labelledby="project-insights-watch"
        className="rounded-lg border border-border bg-card p-4"
      >
        <h2
          id="project-insights-watch"
          className="mb-2 flex items-center gap-1.5 text-sm font-semibold"
        >
          <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          Watch list
        </h2>
        <ul className="space-y-0.5">
          {WATCH_ITEMS.map((item) => {
            const option: ProjectFocus = { kind: "watch", id: item.id };
            const selected = isSame(focus, option);
            const count = watch[item.id];
            const { icon: Icon, tone, motion } = WATCH_STYLE[item.id];
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${item.label}: ${count}`}
                  disabled={count === 0 && !selected}
                  onClick={() => toggle(option)}
                  className={rowClass(selected)}
                >
                  <Icon
                    aria-hidden="true"
                    data-status-motion={count > 0 ? motion : "none"}
                    className={`status-badge-icon h-4 w-4 shrink-0 ${count > 0 ? tone : "text-muted-foreground"}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{item.label}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {item.detail}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">
                    <CountUp value={count} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
};
