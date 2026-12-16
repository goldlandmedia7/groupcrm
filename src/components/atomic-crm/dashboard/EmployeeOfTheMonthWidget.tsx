import { useMemo } from "react";
import { Link } from "react-router";
import { useGetList } from "ra-core";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Trophy, ArrowRight } from "lucide-react";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import type { Deal, Sale, Task } from "../types";

export const EmployeeOfTheMonthWidget = () => {
  const { data: sales = [], refetch: refetchSales } = useGetList<Sale>(
    "sales",
    {
      pagination: { page: 1, perPage: 100 },
    },
  );
  const { data: tasks = [], refetch: refetchTasks } = useGetList<Task>(
    "tasks",
    {
      pagination: { page: 1, perPage: 500 },
    },
  );
  const { data: deals = [], refetch: refetchDeals } = useGetList<Deal>(
    "deals",
    {
      pagination: { page: 1, perPage: 500 },
    },
  );

  useRealtimeSync(() => {
    refetchSales();
    refetchTasks();
    refetchDeals();
  });

  const topPerformer = useMemo(() => {
    if (tasks.length === 0 && deals.length === 0) return null;
    const ranked = sales
      .filter((s) => !s.disabled)
      .map((sale) => {
        const completedTasks = tasks.filter(
          (t) =>
            (t.owner_id === sale.id || t.sales_id === sale.id) &&
            (t.status === "completed" || Boolean(t.done_date)),
        ).length;
        const wonDeals = deals.filter(
          (d) => d.sales_id === sale.id && d.stage === "won",
        ).length;
        const score = Math.min(100, completedTasks * 10 + wonDeals * 20);
        return { sale, score, completedTasks, wonDeals };
      })
      .sort((a, b) => b.score - a.score);

    return ranked[0]?.score > 0 ? ranked[0] : null;
  }, [sales, tasks, deals]);

  if (!topPerformer)
    return (
      <Card className="border-border bg-card mb-4">
        <CardContent className="p-4 text-center text-muted-foreground">
          <div className="h-24 w-24 rounded-full mx-auto mb-3 border border-muted/50 flex items-center justify-center">
            <Trophy className="h-6 w-6 opacity-50" />
          </div>
          <p className="text-sm">No performers yet</p>
        </CardContent>
      </Card>
    );

  const { sale, score, completedTasks, wonDeals } = topPerformer;
  const fullName = `${sale.first_name} ${sale.last_name}`.trim();

  return (
    <Card className="border-border bg-card mb-4">
      <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            {sale.avatar?.src ? (
              <img
                src={sale.avatar.src}
                alt={fullName}
                className="h-12 w-12 rounded-full object-cover border border-border"
              />
            ) : (
              <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center font-bold text-sm">
                {fullName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 bg-primary text-primary-foreground p-0.5 rounded-full shadow">
              <Trophy className="h-3 w-3" />
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-primary uppercase tracking-wide">
                Top Contributor
              </span>
              <Badge variant="outline" className="text-[9px] font-bold">
                {sale.department || "Operations"}
              </Badge>
            </div>
            <h4 className="text-sm font-bold">
              {fullName} · {sale.role_name || "Team Member"}
            </h4>
            <p className="text-[11px] text-muted-foreground line-clamp-1">
              Score {score}/100 · {completedTasks} tasks completed · {wonDeals}{" "}
              deals won
            </p>
          </div>
        </div>

        <Link
          to="/performance"
          className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 shrink-0 self-end sm:self-center"
        >
          View Rankings <ArrowRight className="h-3 w-3" />
        </Link>
      </CardContent>
    </Card>
  );
};

export default EmployeeOfTheMonthWidget;
