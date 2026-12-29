import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotify } from "ra-core";
import { CheckCheck, CircleDashed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReportShiftHours } from "../shifts/ReportShiftHours";
import { useDayShifts } from "../shifts/useShifts";
import { WORK_KEY, useAssignablePeople, type WorkContext } from "./useWorkData";
import { acknowledgeReport, listReports } from "./workApi";
import { localDateInput } from "./taskGroups";
import { personName } from "./workTypes";

/** Team end-of-day reports for a day, with who has not reported yet. */
export function ReportsView({ context }: { context: WorkContext }) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [day, setDay] = useState(localDateInput());
  const { people, byId } = useAssignablePeople(context.workTenantId);
  const reports = useQuery({
    queryKey: [...WORK_KEY, "reports", context.tenantId, day],
    queryFn: () => listReports(context.tenantId, day),
    meta: { persist: false },
  });

  const shifts = useDayShifts(context.tenantId, day);

  const reported = new Set((reports.data ?? []).map((item) => item.user_id));
  const missing = people.filter((person) => !reported.has(person.user_id));

  const acknowledge = async (reportId: number) => {
    try {
      await acknowledgeReport(reportId);
      await queryClient.invalidateQueries({ queryKey: WORK_KEY });
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not acknowledge", {
        type: "error",
      });
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="reports-day" className="text-sm font-medium">
            Day
          </label>
          <Input
            id="reports-day"
            type="date"
            className="mt-1 h-10 w-44"
            value={day}
            max={localDateInput()}
            onChange={(event) => setDay(event.target.value)}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          {reports.data?.length ?? 0} submitted · {missing.length} not yet
        </p>
      </div>

      {reports.error && (
        <p role="alert" className="text-sm text-destructive">
          {reports.error.message}
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {(reports.data ?? []).map((report) => {
          const isOwn = report.user_id === context.userId;
          return (
            <article key={report.id} className="rounded-lg border bg-card p-4">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium">
                  {personName(byId.get(report.user_id))}
                </h3>
                {report.acknowledged_at ? (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCheck className="size-4" /> Read by{" "}
                    {personName(byId.get(report.acknowledged_by ?? ""))}
                  </span>
                ) : (
                  !isOwn && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 sm:h-8"
                      onClick={() => void acknowledge(report.id)}
                    >
                      Mark as read
                    </Button>
                  )
                )}
              </header>
              <p className="mt-1 text-xs text-muted-foreground">
                {report.completed_task_ids.length} task(s) completed
                {report.submitted_at &&
                  ` · sent ${new Date(report.submitted_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
              </p>
              {shifts.isSuccess && (
                <div className="mt-2">
                  <ReportShiftHours
                    shifts={shifts.data.filter(
                      (shift) =>
                        shift.user_id === report.user_id &&
                        shift.tenant_id === report.tenant_id,
                    )}
                  />
                </div>
              )}
              <p className="mt-3 whitespace-pre-wrap text-sm">
                {report.summary}
              </p>
              {report.blockers && (
                <div className="mt-3 rounded-md bg-amber-500/10 p-2 text-sm">
                  <span className="font-medium">Blockers: </span>
                  <span className="whitespace-pre-wrap">{report.blockers}</span>
                </div>
              )}
              {report.plan_for_tomorrow && (
                <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">
                    Tomorrow:{" "}
                  </span>
                  {report.plan_for_tomorrow}
                </p>
              )}
            </article>
          );
        })}
      </div>

      {missing.length > 0 && (
        <div className="rounded-lg border border-dashed p-4">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <CircleDashed className="size-4" /> No report yet
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {missing.map((person) => personName(person)).join(", ")}
          </p>
        </div>
      )}
    </section>
  );
}
