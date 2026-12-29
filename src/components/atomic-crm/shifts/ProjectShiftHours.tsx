import { useQuery } from "@tanstack/react-query";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { formatProjectDate } from "../projects/projectStatus";
import { WORK_KEY } from "../work/useWorkData";
import { listPeopleNames } from "../work/workApi";
import { personName } from "../work/workTypes";
import { listProjectSegments } from "./shiftApi";
import { dubaiToday, formatHours, hoursByDay } from "./shiftTime";
import { SHIFT_KEY } from "./useShifts";

const SHOWN_DAYS = 30;

/** Clocked hours on this project, beside its daily site logs. */
export function ProjectShiftHours({ projectId }: { projectId: number }) {
  return isSupabaseBackendAvailable() ? (
    <LiveProjectShiftHours projectId={projectId} />
  ) : null;
}

function LiveProjectShiftHours({ projectId }: { projectId: number }) {
  const since = dubaiToday(new Date(Date.now() - SHOWN_DAYS * 86_400_000));
  const { data = [], error } = useQuery({
    queryKey: [...SHIFT_KEY, "project", projectId, since],
    queryFn: () => listProjectSegments(projectId, since),
    meta: { persist: false },
  });
  const names = useQuery({
    queryKey: [...WORK_KEY, "names"],
    queryFn: listPeopleNames,
    staleTime: 5 * 60_000,
    meta: { persist: false },
  });
  const rows = hoursByDay(data, Date.now());
  const total = rows.reduce((sum, row) => sum + row.seconds, 0);
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">
          Shift hours, last {SHOWN_DAYS} days
        </h3>
        <p className="font-semibold tabular-nums">{formatHours(total)}</p>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hours clocked on this project yet. People choose the project when
          they clock in.
        </p>
      ) : (
        <ul className="max-h-64 divide-y overflow-y-auto text-sm">
          {rows.map((row) => (
            <li
              key={`${row.day}-${row.userId}`}
              className="flex justify-between gap-3 py-2"
            >
              <span>
                {personName(
                  names.data?.find((person) => person.user_id === row.userId),
                )}{" "}
                <span className="text-muted-foreground">
                  · {formatProjectDate(row.day)}
                </span>
              </span>
              <span className="tabular-nums">{formatHours(row.seconds)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Includes only the people whose hours you may see.
      </p>
    </section>
  );
}
