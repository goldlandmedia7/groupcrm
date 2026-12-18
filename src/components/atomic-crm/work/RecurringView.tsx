import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotify } from "ra-core";
import { Repeat, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WORK_KEY, useAssignablePeople, type WorkContext } from "./useWorkData";
import {
  deleteRecurrence,
  listRecurrences,
  setRecurrenceActive,
} from "./workApi";
import { describeWeekdays } from "./taskGroups";
import { PRIORITY_LABELS, personName } from "./workTypes";

/** Recurring task templates; each creates that day's task when due. */
export function RecurringView({ context }: { context: WorkContext }) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const { byId } = useAssignablePeople(context.workTenantId);
  const recurrences = useQuery({
    queryKey: [...WORK_KEY, "recurrences", context.tenantId],
    queryFn: () => listRecurrences(context.tenantId),
    meta: { persist: false },
  });

  const run = async (work: () => Promise<void>) => {
    try {
      await work();
      await queryClient.invalidateQueries({ queryKey: WORK_KEY });
    } catch (error) {
      notify(error instanceof Error ? error.message : "Update failed", {
        type: "error",
      });
    }
  };

  if (recurrences.error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {recurrences.error.message}
      </p>
    );
  }
  if (!recurrences.data?.length) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        <Repeat className="size-4" /> No recurring tasks yet. Use &ldquo;Assign
        task&rdquo; and tick &ldquo;Repeat this task&rdquo; for daily routines
        like site photos or follow-up calls.
      </p>
    );
  }

  return (
    <div className="divide-y rounded-lg border">
      {recurrences.data.map((item) => (
        <div
          key={item.id}
          className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p
              className={`truncate text-sm font-medium ${item.is_active ? "" : "text-muted-foreground line-through"}`}
            >
              {item.title}
            </p>
            <p className="text-xs text-muted-foreground">
              {personName(byId.get(item.assignee_user_id))} ·{" "}
              {describeWeekdays(item.weekdays)} by {item.due_time.slice(0, 5)}
              {item.priority !== "normal" &&
                ` · ${PRIORITY_LABELS[item.priority]}`}
              {item.review_required && " · needs approval"}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-9 sm:h-8"
              onClick={() =>
                void run(() => setRecurrenceActive(item.id, !item.is_active))
              }
            >
              {item.is_active ? "Pause" : "Resume"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="size-9 p-0 sm:size-8"
              aria-label={`Delete ${item.title}`}
              onClick={() => {
                if (window.confirm(`Stop and delete "${item.title}"?`)) {
                  void run(() => deleteRecurrence(item.id));
                }
              }}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
