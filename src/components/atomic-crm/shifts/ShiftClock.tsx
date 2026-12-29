import { useState } from "react";
import { useGetList } from "ra-core";
import { Coffee, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Project } from "../types";
import type { WorkContext } from "../work/useWorkData";
import { ShiftStatusBadge } from "./ShiftStatusBadge";
import {
  formatClockTime,
  formatHours,
  formatTimer,
  openSegment,
  secondsOf,
  shiftState,
} from "./shiftTime";
import { useClockAction, useNow, useOpenShift } from "./useShifts";

/** Clock in, take a break, change project and clock out. */
export function ShiftClock({ context }: { context: WorkContext }) {
  const { data: shift, error, isPending } = useOpenShift(context.userId);
  const clock = useClockAction();
  const now = useNow(!!shift);
  const current = shift ? openSegment(shift) : undefined;
  const state = shift ? shiftState(shift, now) : null;
  const tenantId = shift?.tenant_id ?? context.workTenantId;
  const company = context.companies.find((item) => item.id === tenantId)?.name;

  // Null until the person picks something, so the running project shows.
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const lastProject = shift?.segments
    .filter((item) => item.kind === "work")
    .at(-1);
  const projectValue = picked ?? String(lastProject?.project_id ?? "");
  const projectId = projectValue ? Number(projectValue) : null;
  const { data: projects = [] } = useGetList<Project>("projects", {
    pagination: { page: 1, perPage: 200 },
    sort: { field: "name", order: "ASC" },
    filter: { "tenant_id@eq": tenantId },
  });
  const isChanged =
    state === "working" &&
    (projectId !== (current?.project_id ?? null) || note.trim() !== "");

  const run = (action: Parameters<typeof clock.mutate>[0]) =>
    clock.mutate(action, {
      onSuccess: () => {
        setPicked(null);
        setNote("");
      },
    });

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error.message}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-3xl font-semibold tabular-nums">
            {formatTimer(shift ? secondsOf([shift], "work", now) : 0)}
          </p>
          <p className="text-xs text-muted-foreground">
            {shift
              ? `${company} · since ${formatClockTime(shift.started_at)} · break ${formatHours(secondsOf([shift], "break", now))}`
              : company}
          </p>
        </div>
        <ShiftStatusBadge state={state} />
      </div>

      {state === "review" ? (
        <p className="rounded-md bg-amber-500/10 p-3 text-sm">
          You did not clock out of this shift. Clock out now and ask your
          manager to correct the time.
        </p>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="shift-project">Project</Label>
            <select
              id="shift-project"
              value={projectValue}
              onChange={(event) => setPicked(event.target.value)}
              className="h-10 w-full rounded-md border bg-background px-2 text-sm"
            >
              <option value="">General work (no project)</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="shift-note">What are you working on?</Label>
            <Input
              id="shift-note"
              value={note}
              maxLength={300}
              placeholder={current?.note ?? "Optional"}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        {!shift && (
          <Button
            className="h-11 flex-1 sm:h-9"
            disabled={isPending || clock.isPending || !context.userId}
            onClick={() => run({ type: "in", tenantId, projectId, note })}
          >
            <Play className="mr-2 size-4" /> Clock in
          </Button>
        )}
        {isChanged && (
          <Button
            className="h-11 w-full sm:h-9"
            disabled={clock.isPending}
            onClick={() => run({ type: "work", projectId, note })}
          >
            Switch to this work
          </Button>
        )}
        {state === "working" && (
          <Button
            variant="outline"
            className="h-11 flex-1 sm:h-9"
            disabled={clock.isPending}
            onClick={() => run({ type: "break" })}
          >
            <Coffee className="mr-2 size-4" /> Take a break
          </Button>
        )}
        {state === "break" && (
          <Button
            className="h-11 flex-1 sm:h-9"
            disabled={clock.isPending}
            onClick={() => run({ type: "work", projectId, note })}
          >
            <Play className="mr-2 size-4" /> Back to work
          </Button>
        )}
        {shift && (
          <Button
            variant="destructive"
            className="h-11 flex-1 sm:h-9"
            disabled={clock.isPending}
            onClick={() => run({ type: "out" })}
          >
            <Square className="mr-2 size-4" /> Clock out
          </Button>
        )}
      </div>
    </div>
  );
}
