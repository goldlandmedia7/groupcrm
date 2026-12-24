import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router";
import { useCanAccess, useGetList } from "ra-core";
import {
  ArrowUpRight,
  FileText,
  FolderKanban,
  Receipt,
  Target,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveTenant } from "@/hooks/useTenant";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { CountUp } from "../misc/CountUp";
import type { Deal, Invoice, Project, Quotation } from "../types";
import { dashboardFigures } from "./headlineFigures";

const compactAED = (value: number) =>
  `AED ${new Intl.NumberFormat("en-AE", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value)}`;

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

const LIST = { pagination: { page: 1, perPage: 1000 } } as const;

/** Records of one resource, only fetched when the user may list it. */
function useAllowedList<T extends { id: unknown }>(
  resource: string,
  filter: Record<string, unknown>,
) {
  const access = useCanAccess({ resource, action: "list" });
  const allowed = access.canAccess === true;
  const list = useGetList<T & { id: string | number }>(
    resource,
    { ...LIST, filter },
    { enabled: allowed },
  );
  return {
    allowed,
    isPending: access.isPending || (allowed && list.isPending),
    data: (list.data ?? []) as T[],
    refetch: list.refetch,
  };
}

/** Open pipeline, quotes with clients, money owed and projects, at a glance. */
export function DashboardFigures() {
  const { companyFilter } = useActiveTenant();
  const deals = useAllowedList<Deal>("deals", {
    "archived_at@is": null,
    ...companyFilter,
  });
  const quotes = useAllowedList<Quotation>("quotations", companyFilter);
  const invoices = useAllowedList<Invoice>("invoices", companyFilter);
  const projects = useAllowedList<Project>("projects", companyFilter);

  useRealtimeSync(() => {
    for (const source of [deals, quotes, invoices, projects]) {
      if (source.allowed) void source.refetch();
    }
  });

  const figures = dashboardFigures({
    deals: deals.data,
    quotes: quotes.data,
    invoices: invoices.data,
    projects: projects.data,
  });

  const cards: (FigureCardProps & { show: boolean; loading: boolean })[] = [
    {
      show: deals.allowed,
      loading: deals.isPending,
      to: "/deals",
      icon: Target,
      label: "Open leads",
      value: <CountUp value={figures.openLeads.value} format={compactAED} />,
      detail: plural(figures.openLeads.count, "lead") + " in the pipeline",
    },
    {
      show: quotes.allowed,
      loading: quotes.isPending,
      to: "/quotes",
      icon: FileText,
      label: "Quotes with clients",
      value: <CountUp value={figures.quotesWaiting.count} />,
      detail:
        figures.quotesWaiting.expired > 0
          ? `${compactAED(figures.quotesWaiting.value)} · ${figures.quotesWaiting.expired} past validity`
          : `${compactAED(figures.quotesWaiting.value)} awaiting a decision`,
      alert: figures.quotesWaiting.expired > 0,
    },
    {
      show: invoices.allowed,
      loading: invoices.isPending,
      to: "/invoices",
      icon: Receipt,
      label: "Outstanding",
      value: <CountUp value={figures.outstanding.value} format={compactAED} />,
      detail:
        figures.outstanding.overdue > 0
          ? `${compactAED(figures.outstanding.overdue)} overdue`
          : plural(figures.outstanding.count, "unpaid invoice"),
      alert: figures.outstanding.overdue > 0,
    },
    {
      show: projects.allowed,
      loading: projects.isPending,
      to: "/projects",
      icon: FolderKanban,
      label: "Open projects",
      value: <CountUp value={figures.openProjects.count} />,
      detail:
        figures.openProjects.needsAttention > 0
          ? `${figures.openProjects.needsAttention} need attention`
          : "All on track",
      alert: figures.openProjects.needsAttention > 0,
    },
  ];
  const visible = cards.filter((card) => card.show || card.loading);
  if (visible.length === 0) return null;

  return (
    <section
      aria-label="Key figures"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      {visible.map(({ show: _show, loading, ...card }, index) =>
        loading ? (
          <Skeleton key={card.to} className="h-[7.5rem] rounded-xl" />
        ) : (
          <FigureCard key={card.to} {...card} index={index} />
        ),
      )}
    </section>
  );
}

interface FigureCardProps {
  to: string;
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  detail: string;
  alert?: boolean;
  index?: number;
}

function FigureCard({
  to,
  icon: Icon,
  label,
  value,
  detail,
  alert,
  index = 0,
}: FigureCardProps) {
  return (
    <Link
      to={to}
      style={{ "--i": index } as CSSProperties}
      className="ui-rise group relative flex flex-col gap-2 rounded-xl border border-border/60 bg-card p-4 no-underline shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="size-4" />
          </span>
          {label}
        </span>
        <ArrowUpRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
      </span>
      <span className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
        {value}
      </span>
      <span
        className={`text-xs font-medium ${alert ? "text-red-500" : "text-muted-foreground"}`}
      >
        {detail}
      </span>
    </Link>
  );
}
