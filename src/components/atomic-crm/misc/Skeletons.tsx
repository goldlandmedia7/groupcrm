import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Loading placeholders shaped like the screens they stand in for, so the page
// does not jump when data arrives. Each exported skeleton is one live region
// that tells screen readers what is loading.

interface RegionProps {
  /** Read out by screen readers, e.g. "Loading quotations". */
  label?: string;
  className?: string;
}

const LoadingRegion = ({
  label = "Loading",
  className,
  children,
}: RegionProps & { children: ReactNode }) => (
  <div
    role="status"
    aria-busy="true"
    aria-live="polite"
    aria-label={label}
    className={className}
  >
    <span className="sr-only">{label}</span>
    {children}
  </div>
);

const range = (count: number) => Array.from({ length: count }, (_, i) => i);

// Varied widths read as text rather than identical bars.
const WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-5/6", "w-2/5", "w-3/5"];
const width = (i: number) => WIDTHS[i % WIDTHS.length];

const HeaderBlock = ({ actions = 1 }: { actions?: number }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="space-y-2">
      <Skeleton className="h-7 w-44" />
      <Skeleton className="h-4 w-64 max-w-full" />
    </div>
    {actions > 0 && (
      <div className="flex gap-2">
        {range(actions).map((i) => (
          <Skeleton
            key={i}
            className={cn("h-9", i === actions - 1 ? "w-32" : "w-40")}
          />
        ))}
      </div>
    )}
  </div>
);

const StatsBlock = ({ count = 4 }: { count?: number }) => (
  <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
    {range(count).map((i) => (
      <div key={i} className="space-y-2 bg-card p-4">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-3 w-16" />
      </div>
    ))}
  </div>
);

const ChipsBlock = ({ count = 5 }: { count?: number }) => (
  <div className="flex gap-1.5 overflow-hidden">
    {range(count).map((i) => (
      <Skeleton key={i} className="h-8 w-20 shrink-0 rounded-full" />
    ))}
  </div>
);

const TableBlock = ({
  rows = 6,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) => (
  <>
    {/* Wide screens: a table. */}
    <div className="hidden overflow-hidden rounded-lg border border-border bg-card md:block">
      <div className="flex gap-4 border-b border-border px-4 py-3">
        {range(columns).map((c) => (
          <Skeleton key={c} className="h-3.5 flex-1" />
        ))}
      </div>
      {range(rows).map((r) => (
        <div
          key={r}
          className="flex items-center gap-4 border-b border-border px-4 py-3.5 last:border-0"
        >
          {range(columns).map((c) => (
            <div key={c} className="flex-1 space-y-1.5">
              <Skeleton className={cn("h-4", width(r + c))} />
              {c === 0 && <Skeleton className="h-3 w-1/3" />}
            </div>
          ))}
        </div>
      ))}
    </div>
    {/* Phones: cards. */}
    <div className="space-y-2 md:hidden">
      {range(Math.min(rows, 4)).map((r) => (
        <CardRow key={r} index={r} />
      ))}
    </div>
  </>
);

const CardRow = ({ index }: { index: number }) => (
  <div className="space-y-2 rounded-lg border border-border bg-card p-3">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className={cn("h-4", width(index))} />
        <Skeleton className="h-3 w-1/3" />
      </div>
      <Skeleton className="h-5 w-16 rounded-full" />
    </div>
    <Skeleton className={cn("h-3", width(index + 2))} />
  </div>
);

/**
 * Figure tiles shown above a list while it loads. Decorative: the list's own
 * skeleton announces the loading.
 */
export const StatCardsSkeleton = ({ count = 4 }: { count?: number }) => (
  <div aria-hidden="true">
    <StatsBlock count={count} />
  </div>
);

/** The dashboard: a banner, then lists and a chart in three columns. */
export const DashboardSkeleton = ({
  label = "Loading dashboard",
}: RegionProps) => (
  <LoadingRegion label={label} className="mt-1 space-y-4">
    <Skeleton className="h-24 w-full rounded-lg" />
    <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
      <div className="space-y-3 md:col-span-3">
        {range(4).map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className={cn("h-3.5", width(i))} />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-4 md:col-span-6">
        <Skeleton className="h-56 w-full rounded-lg" />
        {range(3).map((i) => (
          <Skeleton key={i} className={cn("h-4", width(i))} />
        ))}
      </div>
      <div className="space-y-2 md:col-span-3">
        {range(5).map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  </LoadingRegion>
);

/** Generic page: header, figures and a table. Used while a page's code loads. */
export const PageSkeleton = ({ label = "Loading page" }: RegionProps) => (
  <LoadingRegion label={label} className="space-y-5">
    <HeaderBlock />
    <StatsBlock />
    <TableBlock />
  </LoadingRegion>
);

/** A list page: optional header, figures and status chips above a table. */
export const ListPageSkeleton = ({
  label = "Loading",
  header = true,
  stats = 0,
  chips = 0,
  rows,
  columns,
  className,
}: RegionProps & {
  header?: boolean;
  stats?: number;
  chips?: number;
  rows?: number;
  columns?: number;
}) => (
  <LoadingRegion label={label} className={cn("space-y-5", className)}>
    {header && <HeaderBlock />}
    {stats > 0 && <StatsBlock count={stats} />}
    {chips > 0 && <ChipsBlock count={chips} />}
    <TableBlock rows={rows} columns={columns} />
  </LoadingRegion>
);

/** Just the rows of a table (or cards on phones), for inside an existing page. */
export const TableSkeleton = ({
  label = "Loading",
  rows,
  columns,
  className,
}: RegionProps & { rows?: number; columns?: number }) => (
  <LoadingRegion label={label} className={className}>
    <TableBlock rows={rows} columns={columns} />
  </LoadingRegion>
);

/** A stack of cards, e.g. invoices, meetings or tasks. */
export const CardListSkeleton = ({
  label = "Loading",
  count = 4,
  className,
}: RegionProps & { count?: number }) => (
  <LoadingRegion label={label} className={cn("space-y-2", className)}>
    {range(count).map((i) => (
      <CardRow key={i} index={i} />
    ))}
  </LoadingRegion>
);

/** A board of columns with cards, e.g. the leads pipeline. */
export const BoardSkeleton = ({
  label = "Loading",
  columns = 5,
  className,
}: RegionProps & { columns?: number }) => (
  <LoadingRegion
    label={label}
    className={cn("flex gap-3 overflow-hidden", className)}
  >
    {range(columns).map((c) => (
      <div
        key={c}
        className="w-64 shrink-0 space-y-2 rounded-lg bg-muted/40 p-2 md:flex-1"
      >
        <div className="flex items-center justify-between px-1 py-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-6" />
        </div>
        {range(3 - (c % 2)).map((i) => (
          <div
            key={i}
            className="space-y-2 rounded-md border border-border bg-card p-3"
          >
            <Skeleton className={cn("h-4", width(c + i))} />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    ))}
  </LoadingRegion>
);

/** A record page: title, details, tabs and content beside a side panel. */
export const DetailSkeleton = ({
  label = "Loading",
  aside = true,
  className,
}: RegionProps & { aside?: boolean }) => (
  <LoadingRegion
    label={label}
    className={cn("flex flex-col gap-6 lg:flex-row", className)}
  >
    <div className="min-w-0 flex-1 space-y-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-12 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-6 w-56 max-w-full" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
      <div className="flex gap-2">
        {range(4).map((i) => (
          <Skeleton key={i} className="h-8 w-24" />
        ))}
      </div>
      <div className="space-y-3 rounded-lg border border-border bg-card p-4">
        {range(5).map((i) => (
          <Skeleton key={i} className={cn("h-4", width(i))} />
        ))}
      </div>
    </div>
    {aside && (
      <div className="w-full shrink-0 space-y-3 lg:w-72">
        {range(3).map((i) => (
          <div
            key={i}
            className="space-y-2 rounded-lg border border-border bg-card p-4"
          >
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className={cn("h-4", width(i + 1))} />
          </div>
        ))}
      </div>
    )}
  </LoadingRegion>
);

/** Conversations on the left and messages on the right. */
export const ChatSkeleton = ({
  label = "Loading messages",
  className,
}: RegionProps) => (
  <LoadingRegion
    label={label}
    className={cn(
      "flex h-[70vh] overflow-hidden rounded-lg border border-border bg-card",
      className,
    )}
  >
    <div className="w-full space-y-1 border-border p-2 md:w-72 md:border-e">
      {range(7).map((i) => (
        <div key={i} className="flex items-center gap-3 rounded-md p-2">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className={cn("h-3.5", width(i))} />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
    <div className="hidden flex-1 flex-col justify-end gap-3 p-4 md:flex">
      {range(5).map((i) => (
        <Skeleton
          key={i}
          className={cn("h-10 rounded-2xl", i % 2 ? "ms-auto w-2/5" : "w-1/2")}
        />
      ))}
      <Skeleton className="mt-2 h-11 w-full" />
    </div>
  </LoadingRegion>
);

/** Message bubbles, for an open conversation that is still loading. */
export const MessageListSkeleton = ({
  label = "Loading messages",
  className,
}: RegionProps) => (
  <LoadingRegion label={label} className={cn("space-y-4", className)}>
    {range(6).map((i) => (
      <div
        key={i}
        className={cn(
          "flex items-end gap-2",
          i % 3 === 1 && "flex-row-reverse",
        )}
      >
        <Skeleton className="size-7 shrink-0 rounded-full" />
        <div className={cn("space-y-1.5", i % 3 === 1 ? "items-end" : "")}>
          <Skeleton className="h-3 w-20" />
          <Skeleton
            className={cn("h-9 rounded-2xl", ["w-56", "w-40", "w-72"][i % 3])}
          />
        </div>
      </div>
    ))}
  </LoadingRegion>
);

/** Posts with an author line, text and actions. */
export const FeedSkeleton = ({
  label = "Loading posts",
  count = 3,
  className,
}: RegionProps & { count?: number }) => (
  <LoadingRegion label={label} className={cn("space-y-3", className)}>
    {range(count).map((i) => (
      <div
        key={i}
        className="space-y-3 rounded-lg border border-border bg-card p-4"
      >
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
        <Skeleton className={cn("h-4", width(i))} />
        <Skeleton className={cn("h-4", width(i + 3))} />
        <div className="flex gap-2 pt-1">
          <Skeleton className="h-7 w-16" />
          <Skeleton className="h-7 w-20" />
        </div>
      </div>
    ))}
  </LoadingRegion>
);

/** A few lines, for a small section such as a checklist or activity log. */
export const LinesSkeleton = ({
  label = "Loading",
  lines = 3,
  className,
}: RegionProps & { lines?: number }) => (
  <LoadingRegion label={label} className={cn("space-y-2 py-1", className)}>
    {range(lines).map((i) => (
      <Skeleton key={i} className={cn("h-4", width(i))} />
    ))}
  </LoadingRegion>
);

/** Labelled fields, e.g. settings or a profile. */
export const FormSkeleton = ({
  label = "Loading",
  fields = 6,
  className,
}: RegionProps & { fields?: number }) => (
  <LoadingRegion
    label={label}
    className={cn(
      "space-y-4 rounded-lg border border-border bg-card p-4 sm:p-6",
      className,
    )}
  >
    {range(fields).map((i) => (
      <div key={i} className="space-y-1.5">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-9 w-full" />
      </div>
    ))}
  </LoadingRegion>
);
