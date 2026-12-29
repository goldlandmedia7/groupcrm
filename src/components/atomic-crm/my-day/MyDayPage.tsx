import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  ListTodo,
  Plus,
  Repeat,
  Send,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { AssignTaskDialog } from "../work/AssignTaskDialog";
import { EndOfDayDialog } from "../work/EndOfDayDialog";
import { MyTasksView } from "../work/MyTasksView";
import { RecurringView } from "../work/RecurringView";
import { ReportsView } from "../work/ReportsView";
import { TaskDrawer } from "../work/TaskDrawer";
import { TeamBoard } from "../work/TeamBoard";
import { groupMyTasks, isOverdue, localDateInput } from "../work/taskGroups";
import { useTaskActionRunner } from "../work/useTaskActionRunner";
import {
  WORK_KEY,
  useAssignablePeople,
  useTasks,
  useWorkContext,
  useWorkLiveUpdates,
} from "../work/useWorkData";
import { generateRecurringTasks, listReports } from "../work/workApi";
import { WorktimeTrackerWidget } from "../layout/WorktimeTrackerWidget";
import { ShiftsView } from "../shifts/ShiftsView";
import { CardListSkeleton } from "../misc/Skeletons";

type WorkTab = "mine" | "team" | "reports" | "shifts" | "recurring";

/**
 * My Day: each person's live task list, the team board for managers,
 * end-of-day reports and recurring routines. Every list updates in real time.
 */
export const MyDayPage = () => {
  if (!isSupabaseBackendAvailable()) {
    return (
      <p className="m-6 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        Task management needs the live backend and is not available in the demo
        data mode.
      </p>
    );
  }
  return <WorkWorkspace />;
};

function WorkWorkspace() {
  const context = useWorkContext();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as WorkTab | null) ?? "mine";
  const openTaskId = Number(params.get("task")) || null;
  const [isAssigning, setIsAssigning] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const runner = useTaskActionRunner();
  useWorkLiveUpdates();

  const { people, byId } = useAssignablePeople(context.workTenantId);
  const tasksQuery = useTasks({ tenantId: context.tenantId, recentDays: 2 });
  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const today = localDateInput();
  const reportsToday = useQuery({
    queryKey: [...WORK_KEY, "reports", context.tenantId, today],
    queryFn: () => listReports(context.tenantId, today),
    meta: { persist: false },
  });

  // Today's recurring tasks are created when anyone opens My Day.
  useEffect(() => {
    const companies = context.tenantId
      ? [context.tenantId]
      : context.companies.map((company) => company.id);
    void Promise.allSettled(companies.map(generateRecurringTasks)).then(
      (results) => {
        if (results.some((result) => result.status === "fulfilled")) {
          void queryClient.invalidateQueries({ queryKey: WORK_KEY });
        }
      },
    );
  }, [context.tenantId, context.companies, queryClient]);

  const myTasks = tasks.filter(
    (task) => task.assignee_user_id === context.userId,
  );
  const reviewQueue = tasks.filter(
    (task) =>
      task.status === "awaiting_review" &&
      task.assignee_user_id !== context.userId &&
      (task.assigned_by === context.userId ||
        byId.get(task.assignee_user_id ?? "")?.manager_user_id ===
          context.userId),
  );
  const groups = groupMyTasks(myTasks);
  const openMine = myTasks.filter((task) =>
    ["todo", "in_progress", "on_hold"].includes(task.status),
  );
  const myReport = reportsToday.data?.find(
    (report) => report.user_id === context.userId,
  );
  const managesPeople = people.some(
    (person) => person.user_id !== context.userId,
  );
  const openTask = tasks.find((task) => task.id === openTaskId);

  const setTab = (next: WorkTab) =>
    setParams((current) => {
      const copy = new URLSearchParams(current);
      copy.set("tab", next);
      return copy;
    });
  const setOpenTask = (taskId: number | null) =>
    setParams((current) => {
      const copy = new URLSearchParams(current);
      if (taskId) copy.set("task", String(taskId));
      else copy.delete("task");
      return copy;
    });

  const tabs: Array<{ id: WorkTab; label: string; icon: typeof ListTodo }> = [
    { id: "mine", label: "My tasks", icon: ListTodo },
    ...(managesPeople
      ? [{ id: "team" as const, label: "Team board", icon: Users }]
      : []),
    { id: "reports", label: "Daily reports", icon: FileText },
    { id: "shifts", label: "Shifts", icon: Clock },
    { id: "recurring", label: "Recurring", icon: Repeat },
  ];
  const stats = [
    {
      label: "Open",
      value: openMine.length,
      icon: ClipboardList,
      tone: "",
    },
    {
      label: "Overdue",
      value: myTasks.filter((task) => isOverdue(task)).length,
      icon: AlertTriangle,
      tone: "text-red-600 dark:text-red-400",
    },
    {
      label: "Done today",
      value: groups.finished.length,
      icon: CheckCircle2,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 md:p-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {new Date().toLocaleDateString([], {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </p>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">
            My Day
          </h1>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {/* On larger screens the clock is in the top bar. */}
          <div className="col-span-2 grid md:hidden">
            <WorktimeTrackerWidget />
          </div>
          <Button
            variant="outline"
            className="h-11 sm:h-9"
            onClick={() => setIsReporting(true)}
          >
            <Send className="mr-2 size-4" />
            {myReport ? "Update report" : "End-of-day report"}
          </Button>
          <Button className="h-11 sm:h-9" onClick={() => setIsAssigning(true)}>
            <Plus className="mr-2 size-4" /> Assign task
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-2 sm:max-w-md">
        {stats.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="rounded-lg border bg-card p-3">
            <p
              className={cn(
                "flex items-center gap-1.5 text-xs text-muted-foreground",
                tone,
              )}
            >
              <Icon className="size-3.5" /> {label}
            </p>
            <p className={cn("text-2xl font-semibold", tone)}>{value}</p>
          </div>
        ))}
      </div>

      <nav
        aria-label="My Day sections"
        className="flex gap-1 overflow-x-auto border-b"
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm",
              tab === id
                ? "border-primary font-medium"
                : "border-transparent text-muted-foreground",
            )}
          >
            <Icon className="size-4" /> {label}
            {id === "mine" && reviewQueue.length > 0 && (
              <span className="rounded-full bg-violet-600 px-1.5 text-[11px] text-white">
                {reviewQueue.length}
              </span>
            )}
          </button>
        ))}
      </nav>

      {tasksQuery.error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {tasksQuery.error.message}
        </p>
      )}

      {tasksQuery.isLoading ? (
        <CardListSkeleton label="Loading tasks" count={5} />
      ) : tab === "team" && managesPeople ? (
        <TeamBoard
          tasks={tasks}
          viewerId={context.userId}
          people={people}
          byId={byId}
          onOpen={(task) => setOpenTask(task.id)}
          onAction={runner.run}
        />
      ) : tab === "reports" ? (
        <ReportsView context={context} />
      ) : tab === "shifts" ? (
        <ShiftsView context={context} />
      ) : tab === "recurring" ? (
        <RecurringView context={context} />
      ) : (
        <MyTasksView
          myTasks={myTasks}
          reviewQueue={reviewQueue}
          viewerId={context.userId}
          byId={byId}
          onOpen={(task) => setOpenTask(task.id)}
          onAction={runner.run}
        />
      )}

      {openTask && (
        <TaskDrawer
          task={openTask}
          viewerId={context.userId}
          people={byId}
          onAction={runner.run}
          onClose={() => setOpenTask(null)}
        />
      )}
      {isAssigning && (
        <AssignTaskDialog
          context={context}
          onClose={() => setIsAssigning(false)}
        />
      )}
      {isReporting && (
        <EndOfDayDialog
          tenantId={context.workTenantId}
          userId={context.userId}
          finishedToday={groups.finished}
          openTasks={openMine}
          existing={myReport}
          onClose={() => setIsReporting(false)}
        />
      )}
      {runner.dialog}
    </main>
  );
}
