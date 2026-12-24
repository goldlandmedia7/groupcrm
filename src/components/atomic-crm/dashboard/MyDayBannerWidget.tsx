import { useGetIdentity } from "ra-core";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Calendar,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { groupMyTasks } from "../work/taskGroups";
import { useTasks, useWorkContext } from "../work/useWorkData";

/** Greets the signed-in person with today's real task counts. */
export const MyDayBannerWidget = () => {
  const { identity } = useGetIdentity();
  const context = useWorkContext();
  const isLive = isSupabaseBackendAvailable() && Boolean(context.userId);
  const { data: tasks = [] } = useTasks(
    {
      tenantId: context.tenantId,
      assigneeUserId: context.userId,
      recentDays: 1,
    },
    isLive,
  );
  const groups = groupMyTasks(tasks);
  const dueNow = groups.overdue.length + groups.today.length;
  const firstName =
    (identity?.fullName as string | undefined)?.split(" ")[0] ?? "there";

  const todayFormatted = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Dubai",
  }).format(new Date());

  return (
    <Card className="border-border/60 bg-muted/20 shadow-xs">
      <CardContent className="flex flex-col justify-between gap-4 p-4 md:flex-row md:items-center md:p-5">
        <div>
          <span className="flex items-center gap-1 text-xs font-semibold text-primary">
            <Calendar className="size-3.5" />
            {todayFormatted}
          </span>
          <h2 className="text-lg font-bold text-foreground">
            Good day, {firstName}!
          </h2>
          {isLive && (
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                <strong className="text-foreground">
                  {dueNow} task{dueNow === 1 ? "" : "s"}
                </strong>{" "}
                due today
              </span>
              {groups.overdue.length > 0 && (
                <span className="flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  <AlertTriangle className="size-3" />
                  {groups.overdue.length} overdue
                </span>
              )}
              {groups.finished.length > 0 && (
                <span className="flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="size-3" />
                  {groups.finished.length} done
                </span>
              )}
            </div>
          )}
        </div>
        <Button
          size="sm"
          className="h-10 gap-1.5 text-xs font-semibold sm:h-8"
          nativeButton={false}
          render={<Link to="/my-day" />}
        >
          <Briefcase className="size-3.5" />
          Open My Day
          <ArrowRight className="size-3.5" />
        </Button>
      </CardContent>
    </Card>
  );
};
