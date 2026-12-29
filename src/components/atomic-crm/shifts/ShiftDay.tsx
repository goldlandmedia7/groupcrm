import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { WorkContext } from "../work/useWorkData";
import { personName, type WorkPerson } from "../work/workTypes";
import { CorrectShiftDialog } from "./CorrectShiftDialog";
import { ShiftStatusBadge } from "./ShiftStatusBadge";
import {
  formatClockTime,
  formatHours,
  secondsOf,
  shiftState,
  type WorkShift,
} from "./shiftTime";
import { useDayShifts, useNow } from "./useShifts";

const projectNames = (shift: WorkShift): string =>
  [
    ...new Set(
      shift.segments
        .filter((segment) => segment.kind === "work")
        .map((segment) =>
          segment.project_id
            ? (segment.project?.name ?? "Another project")
            : "General work",
        ),
    ),
  ].join(", ");

interface ShiftDayProps {
  context: WorkContext;
  day: string;
  /** People whose shifts the viewer may see. */
  people: WorkPerson[];
  byId: Map<string, WorkPerson>;
}

/** Everyone's shifts on one day, with who has not clocked in. */
export function ShiftDay({ context, day, people, byId }: ShiftDayProps) {
  const { data: shifts = [], error } = useDayShifts(context.tenantId, day);
  const [correcting, setCorrecting] = useState<WorkShift | null>(null);
  const now = useNow(
    shifts.some((shift) => !shift.ended_at),
    30_000,
  );
  const userIds = [...new Set(shifts.map((shift) => shift.user_id))];
  const absent = people.filter((person) => !userIds.includes(person.user_id));
  const count = (state: string) =>
    shifts.filter((shift) => shiftState(shift, now) === state).length;

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error.message}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {count("working")} working · {count("break")} on break ·{" "}
        {count("finished")} finished · {absent.length} not clocked in
        {count("review") > 0 && ` · ${count("review")} to correct`}
      </p>
      <ul className="grid gap-3 lg:grid-cols-2">
        {userIds.map((userId) => {
          const own = shifts.filter((shift) => shift.user_id === userId);
          const name = personName(byId.get(userId));
          return (
            <li
              key={userId}
              className="space-y-3 rounded-lg border bg-card p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">{name}</h3>
                <p className="text-sm">
                  <span className="font-semibold tabular-nums">
                    {formatHours(secondsOf(own, "work", now))}
                  </span>{" "}
                  <span className="text-muted-foreground">
                    · break {formatHours(secondsOf(own, "break", now))}
                  </span>
                </p>
              </div>
              {own.map((shift) => (
                <div
                  key={shift.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-sm"
                >
                  <ShiftStatusBadge state={shiftState(shift, now)} />
                  <span className="tabular-nums">
                    {formatClockTime(shift.started_at)} –{" "}
                    {shift.ended_at && !shift.needs_review
                      ? formatClockTime(shift.ended_at)
                      : shiftState(shift, now) === "review"
                        ? "no clock-out"
                        : "now"}
                  </span>
                  <span className="order-last w-full text-muted-foreground sm:order-none sm:w-auto sm:min-w-0 sm:flex-1">
                    {projectNames(shift)}
                  </span>
                  {userId !== context.userId && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="ml-auto h-9 sm:h-8"
                      aria-label={`Correct ${name}'s shift`}
                      onClick={() => setCorrecting(shift)}
                    >
                      Correct
                    </Button>
                  )}
                  {shift.corrected_at && (
                    <p className="order-last w-full text-xs text-muted-foreground">
                      Corrected by{" "}
                      {personName(byId.get(shift.corrected_by ?? ""))}:{" "}
                      {shift.correction_reason}
                    </p>
                  )}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
      {absent.length > 0 && (
        <div className="rounded-lg border border-dashed p-4">
          <h3 className="text-sm font-medium">Not clocked in</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {absent.map((person) => personName(person)).join(", ")}
          </p>
        </div>
      )}
      {correcting && (
        <CorrectShiftDialog
          shift={correcting}
          personName={personName(byId.get(correcting.user_id))}
          onClose={() => setCorrecting(null)}
        />
      )}
    </div>
  );
}
