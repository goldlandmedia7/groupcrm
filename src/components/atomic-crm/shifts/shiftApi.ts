import { getSupabaseClient } from "../providers/supabase/supabase";
import type { WorkPerson } from "../work/workTypes";
import type { ProjectSegment, WorkShift } from "./shiftTime";

const SHIFT_COLUMNS =
  "id, tenant_id, user_id, work_date, started_at, ended_at, needs_review, corrected_by, corrected_at, correction_reason, segments:work_shift_segments(id, kind, project_id, note, started_at, ended_at, project:projects(name))";

const fail = (error: { message?: string } | null, fallback: string): never => {
  throw new Error(error?.message || fallback);
};

const bySegmentStart = (shift: WorkShift): WorkShift => ({
  ...shift,
  segments: [...shift.segments].sort((a, b) =>
    a.started_at.localeCompare(b.started_at),
  ),
});

/** The caller's open shift, if they are clocked in. */
export async function getOpenShift(userId: string): Promise<WorkShift | null> {
  const { data, error } = await getSupabaseClient()
    .from("work_shifts")
    .select(SHIFT_COLUMNS)
    .eq("user_id", userId)
    .is("ended_at", null)
    .maybeSingle();
  if (error) fail(error, "Could not load your shift.");
  return data ? bySegmentStart(data as unknown as WorkShift) : null;
}

/** Shifts of one day the caller may see (their own, and their team's). */
export async function listShifts(
  tenantId: number | null,
  day: string,
): Promise<WorkShift[]> {
  let request = getSupabaseClient()
    .from("work_shifts")
    .select(SHIFT_COLUMNS)
    .eq("work_date", day)
    .order("started_at");
  if (tenantId !== null) request = request.eq("tenant_id", tenantId);
  const { data, error } = await request;
  if (error) fail(error, "Could not load shifts.");
  return ((data ?? []) as unknown as WorkShift[]).map(bySegmentStart);
}

/** People whose shifts the caller may see, in one or several companies. */
export async function listShiftPeople(
  tenantIds: number[],
): Promise<WorkPerson[]> {
  const results = await Promise.all(
    tenantIds.map(async (tenantId) => {
      const { data, error } = await getSupabaseClient().rpc(
        "crm_assignable_users",
        { _tenant_id: tenantId, _permission_key: "daily_reports.list" },
      );
      if (error) fail(error, "Could not load people.");
      return (data ?? []) as WorkPerson[];
    }),
  );
  return [
    ...new Map(
      results.flat().map((person) => [person.user_id, person]),
    ).values(),
  ];
}

export interface ShiftTotal {
  user_id: string;
  /** True for a person's total, false for their hours on one project. */
  is_total: boolean;
  project_id: number | null;
  project_name: string | null;
  days: number;
  work_seconds: number;
  break_seconds: number;
  needs_review: number;
}

export async function listShiftTotals(
  tenantId: number | null,
  from: string,
  to: string,
): Promise<ShiftTotal[]> {
  const { data, error } = await getSupabaseClient().rpc("crm_shift_totals", {
    _tenant_id: tenantId,
    _from: from,
    _to: to,
  });
  if (error) fail(error, "Could not load the totals.");
  return (data ?? []) as ShiftTotal[];
}

/** Work periods on a project since a day, newest first. */
export async function listProjectSegments(
  projectId: number,
  since: string,
): Promise<ProjectSegment[]> {
  const { data, error } = await getSupabaseClient()
    .from("work_shift_segments")
    .select(
      "id, started_at, ended_at, shift:work_shifts!inner(user_id, work_date, started_at, ended_at, needs_review)",
    )
    .eq("project_id", projectId)
    .gte("shift.work_date", since)
    .order("started_at", { ascending: false })
    .limit(1000);
  if (error) fail(error, "Could not load shift hours.");
  return (data ?? []) as unknown as ProjectSegment[];
}

export type ClockAction =
  | {
      type: "in";
      tenantId: number;
      projectId: number | null;
      note: string;
    }
  | { type: "work"; projectId: number | null; note: string }
  | { type: "break" }
  | { type: "out" };

export async function runClockAction(action: ClockAction): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } =
    action.type === "in"
      ? await supabase.rpc("crm_shift_clock_in", {
          _tenant_id: action.tenantId,
          _project_id: action.projectId,
          _note: action.note,
        })
      : action.type === "out"
        ? await supabase.rpc("crm_shift_clock_out")
        : await supabase.rpc("crm_shift_switch", {
            _kind: action.type,
            _project_id: action.type === "work" ? action.projectId : null,
            _note: action.type === "work" ? action.note : null,
          });
  if (error) fail(error, "Could not save. Check your connection.");
}

export async function correctShift(input: {
  shiftId: number;
  startedAt: string;
  endedAt: string;
  reason: string;
}): Promise<void> {
  const { error } = await getSupabaseClient().rpc("crm_correct_shift", {
    _shift_id: input.shiftId,
    _started_at: input.startedAt,
    _ended_at: input.endedAt,
    _reason: input.reason,
  });
  if (error) fail(error, "Could not correct the shift.");
}
