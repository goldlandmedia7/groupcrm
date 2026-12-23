import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarRange } from "lucide-react";
import { Card } from "@/components/ui/card";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { useTasks, useWorkLiveUpdates } from "../work/useWorkData";
import type { Project } from "../types";
import {
  barPosition,
  buildGanttItems,
  buildTimeline,
  type GanttItem,
  type GanttScale,
  type GanttStatus,
} from "./ganttTimeline";

interface GanttTimelineTabProps {
  project: Project;
}

type ItemFilter = "all" | "milestone" | "task";

const STATUS_LABEL: Record<GanttStatus, string> = {
  done: "Done",
  in_progress: "In progress",
  on_hold: "On hold",
  not_started: "Not started",
};

const BAR_STYLE: Record<GanttStatus, string> = {
  done: "bg-emerald-500/25 border-emerald-500/50",
  in_progress: "bg-blue-500/25 border-blue-500/50",
  on_hold: "bg-amber-500/25 border-amber-500/50",
  not_started: "bg-muted border-border",
};

const LABEL_WIDTH = 280;
const WEEK_COLUMN_WIDTH = 64;

/**
 * Read-only timeline of the project's real milestones and tasks. Milestones are
 * changed on the Milestones tab and tasks on the Project Tasks tab.
 */
export const GanttTimelineTab = ({ project }: GanttTimelineTabProps) => {
  const hasBackend = isSupabaseBackendAvailable();
  const [scale, setScale] = useState<GanttScale>("weeks");
  const [filter, setFilter] = useState<ItemFilter>("all");
  useWorkLiveUpdates();
  const tasksQuery = useTasks(
    { tenantId: project.tenant_id, projectId: Number(project.id) },
    hasBackend,
  );

  const { items, undatedCount } = useMemo(
    () => buildGanttItems(project.milestones ?? [], tasksQuery.data ?? []),
    [project.milestones, tasksQuery.data],
  );
  const visible = useMemo(
    () => items.filter((item) => filter === "all" || item.kind === filter),
    [items, filter],
  );
  const today = useMemo(() => new Date(), []);
  const timeline = useMemo(
    () => buildTimeline(visible, today, scale),
    [visible, today, scale],
  );
  const todayLeft = barPosition(timeline, today, today).left;
  const doneCount = items.filter((item) => item.status === "done").length;
  const minWidth =
    scale === "weeks"
      ? LABEL_WIDTH + timeline.columns.length * WEEK_COLUMN_WIDTH
      : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-primary/20 bg-primary/10 p-2.5 text-primary">
            <CalendarRange className="size-5" />
          </div>
          <div>
            <h3 className="text-base font-bold">Timeline</h3>
            <p className="text-xs text-muted-foreground">
              {items.length === 0
                ? "Nothing with a due date yet"
                : `${doneCount} of ${items.length} done`}
              {project.target_completion_date
                ? ` · Target completion ${format(parseISO(project.target_completion_date), "d MMM yyyy")}`
                : " · No target completion date"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Toggle
            label="Scale"
            value={scale}
            options={[
              ["weeks", "Weeks"],
              ["months", "Months"],
            ]}
            onChange={setScale}
          />
          <Toggle
            label="Show"
            value={filter}
            options={[
              ["all", "All"],
              ["milestone", "Milestones"],
              ["task", "Tasks"],
            ]}
            onChange={setFilter}
          />
        </div>
      </div>

      {!hasBackend && (
        <p className="text-xs text-muted-foreground">
          Tasks need the live backend; only milestones are shown in demo mode.
        </p>
      )}
      {tasksQuery.isError && (
        <p role="alert" className="text-sm text-destructive">
          Tasks could not be loaded. Only milestones are shown.
        </p>
      )}

      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {tasksQuery.isPending && hasBackend
            ? "Loading the timeline..."
            : "No milestones or tasks with a due date yet. Add due dates on the Milestones or Project Tasks tab and they appear here."}
        </p>
      ) : (
        <Card className="overflow-hidden border border-border">
          <div className="overflow-x-auto">
            <div style={{ minWidth }} className="text-xs">
              <div className="flex border-b border-border bg-muted/40 font-semibold text-muted-foreground">
                <div
                  style={{ width: LABEL_WIDTH }}
                  className="shrink-0 border-r border-border p-3"
                >
                  Milestone / task
                </div>
                <div className="flex flex-1">
                  {timeline.columns.map((column) => (
                    <div
                      key={column.key}
                      style={{ flex: column.days }}
                      className="truncate border-r border-border/40 p-2 text-center"
                    >
                      {column.label}
                    </div>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-border/40">
                {visible.map((item) => (
                  <GanttRow
                    key={item.id}
                    item={item}
                    position={barPosition(timeline, item.start, item.end)}
                    todayLeft={todayLeft}
                  />
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {undatedCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {undatedCount === 1
            ? "1 milestone or task has no due date and is not shown."
            : `${undatedCount} milestones or tasks have no due date and are not shown.`}
        </p>
      )}
    </div>
  );
};

interface GanttRowProps {
  item: GanttItem;
  position: { left: number; width: number };
  todayLeft: number;
}

function GanttRow({ item, position, todayLeft }: GanttRowProps) {
  const dates =
    item.kind === "milestone"
      ? `Due ${format(item.end, "d MMM yyyy")}`
      : `${format(item.start, "d MMM")} to ${format(item.end, "d MMM yyyy")}`;
  return (
    <div className="flex items-center">
      <div
        style={{ width: LABEL_WIDTH }}
        className="shrink-0 space-y-0.5 border-r border-border p-3"
      >
        <p
          className={`truncate font-semibold ${item.status === "done" ? "text-muted-foreground line-through" : ""}`}
          title={item.title}
        >
          {item.kind === "milestone" ? "◆ " : ""}
          {item.title}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {dates} · {STATUS_LABEL[item.status]}
        </p>
      </div>
      <div className="relative h-12 flex-1">
        <div
          style={{ left: `${todayLeft}%` }}
          className="pointer-events-none absolute inset-y-0 w-px bg-red-500/70"
          aria-hidden="true"
        />
        {item.kind === "milestone" ? (
          <div
            style={{ left: `${position.left + position.width / 2}%` }}
            className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border ${BAR_STYLE[item.status]}`}
            title={`${item.title}: ${STATUS_LABEL[item.status]}`}
          />
        ) : (
          <div
            style={{ left: `${position.left}%`, width: `${position.width}%` }}
            className={`absolute top-1/2 h-6 min-w-2 -translate-y-1/2 rounded-md border ${BAR_STYLE[item.status]}`}
            title={`${item.title}: ${STATUS_LABEL[item.status]}`}
          />
        )}
      </div>
    </div>
  );
}

interface ToggleProps<T extends string> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}

function Toggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: ToggleProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center rounded-lg border border-border/60 bg-muted/60 p-1"
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
            value === option
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
