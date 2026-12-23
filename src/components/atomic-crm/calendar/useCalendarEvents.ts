import { useMemo } from "react";
import { format } from "date-fns";
import { useCanAccess, useGetIdentity, useGetList } from "ra-core";
import { useActiveTenant } from "@/hooks/useTenant";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { getAuthUserId } from "../providers/commons/canAccess";
import {
  CALENDAR_KINDS,
  closingToEvent,
  dealFollowupToEvent,
  followupToEvent,
  meetingToEvent,
  taskToEvent,
  type CalendarEvent,
  type CalendarEventKind,
  type ClosingRow,
  type DealFollowupRow,
  type FollowupRow,
  type MeetingRow,
  type TaskRow,
} from "./calendarEvents";

export type CalendarScope = "mine" | "all";

interface CalendarQuery {
  start: Date;
  /** Exclusive. */
  end: Date;
  scope: CalendarScope;
  kinds: ReadonlySet<CalendarEventKind>;
}

interface ParticipantRow {
  id: number | string;
  meeting_id: number | string;
}

interface MeetingWithHost extends MeetingRow {
  host_id?: string | null;
}

export interface CalendarData {
  events: CalendarEvent[];
  isPending: boolean;
  hasError: boolean;
  /** Kinds the signed-in person may see at all. */
  allowedKinds: CalendarEventKind[];
}

const LIST = { page: 1, perPage: 500 };
const NO_PERSIST = { persist: false };

/**
 * Dated work from four existing sources, for one date range. Each request goes
 * through the data provider, so row security on each table decides what the
 * person sees; the role check only avoids asking for resources they cannot open.
 */
export function useCalendarEvents(query: CalendarQuery): CalendarData {
  const { identity } = useGetIdentity();
  const { companyFilter } = useActiveTenant();
  const authUserId = getAuthUserId(identity);
  const salesId = identity?.id;
  const isMine = query.scope === "mine";

  const tasksAccess = useCanAccess({ resource: "tasks", action: "list" });
  const leadsAccess = useCanAccess({ resource: "leads", action: "list" });
  const dealsAccess = useCanAccess({ resource: "deals", action: "list" });
  const meetingsAccess = useCanAccess({ resource: "meetings", action: "list" });

  const fromInstant = query.start.toISOString();
  const toInstant = query.end.toISOString();
  const fromDay = format(query.start, "yyyy-MM-dd");
  const toDay = format(query.end, "yyyy-MM-dd");
  const wants = (kind: CalendarEventKind, allowed: boolean | undefined) =>
    Boolean(allowed) && query.kinds.has(kind) && Boolean(identity);

  const tasks = useGetList<TaskRow & { id: number }>(
    "tasks",
    {
      pagination: LIST,
      sort: { field: "due_date", order: "ASC" },
      filter: {
        ...companyFilter,
        "due_date@gte": fromInstant,
        "due_date@lt": toInstant,
        ...(isMine ? { assignee_user_id: authUserId } : {}),
      },
    },
    { enabled: wants("task", tasksAccess.canAccess), meta: NO_PERSIST },
  );

  const followups = useGetList<FollowupRow & { id: number }>(
    "leads",
    {
      pagination: LIST,
      sort: { field: "next_followup_at", order: "ASC" },
      filter: {
        ...companyFilter,
        "next_followup_at@gte": fromInstant,
        "next_followup_at@lt": toInstant,
        "archived_at@is": null,
        ...(isMine ? { owner_id: salesId } : {}),
      },
      meta: { columns: ["*", "contacts(first_name,last_name)"] },
    },
    { enabled: wants("followup", leadsAccess.canAccess), meta: NO_PERSIST },
  );

  // A lead on the board is "mine" when I own it or created it.
  const dealOwnerFilter = isMine
    ? { "@or": { "owner_id@eq": salesId, "sales_id@eq": salesId } }
    : {};
  const closings = useGetList<ClosingRow & { id: number }>(
    "deals",
    {
      pagination: LIST,
      sort: { field: "expected_closing_date", order: "ASC" },
      filter: {
        ...companyFilter,
        "archived_at@is": null,
        "expected_closing_date@gte": fromDay,
        "expected_closing_date@lt": toDay,
        ...dealOwnerFilter,
      },
    },
    { enabled: wants("closing", dealsAccess.canAccess), meta: NO_PERSIST },
  );

  // Follow-ups on the Leads board are stored on the deal (next_follow_up).
  const dealFollowups = useGetList<DealFollowupRow & { id: number }>(
    "deals",
    {
      pagination: LIST,
      sort: { field: "next_follow_up", order: "ASC" },
      filter: {
        ...companyFilter,
        "archived_at@is": null,
        "next_follow_up@gte": fromInstant,
        "next_follow_up@lt": toInstant,
        ...dealOwnerFilter,
      },
    },
    { enabled: wants("followup", dealsAccess.canAccess), meta: NO_PERSIST },
  );

  const wantsMeetings = wants("meeting", meetingsAccess.canAccess);
  const meetings = useGetList<MeetingWithHost & { id: number }>(
    "meetings",
    {
      pagination: LIST,
      sort: { field: "scheduled_start", order: "ASC" },
      filter: {
        ...companyFilter,
        "scheduled_start@gte": fromInstant,
        "scheduled_start@lt": toInstant,
      },
    },
    { enabled: wantsMeetings, meta: NO_PERSIST },
  );
  // "Mine" includes meetings the person was invited to, not only hosted ones.
  const invitations = useGetList<ParticipantRow>(
    "meeting_participants",
    { pagination: LIST, filter: { user_id: authUserId } },
    {
      enabled: wantsMeetings && isMine && Boolean(authUserId),
      meta: NO_PERSIST,
    },
  );

  useRealtimeSync(() => {
    void tasks.refetch();
    void followups.refetch();
    void closings.refetch();
    void dealFollowups.refetch();
    void meetings.refetch();
  });

  const events = useMemo(() => {
    const invited = new Set(
      (invitations.data ?? []).map((p) => String(p.meeting_id)),
    );
    const myMeetings = (meetings.data ?? []).filter(
      (m) =>
        !isMine ||
        String(m.host_id) === String(authUserId) ||
        invited.has(String(m.id)),
    );
    return [
      ...(tasks.data ?? []).map(taskToEvent),
      ...(followups.data ?? []).map(followupToEvent),
      ...(dealFollowups.data ?? []).map(dealFollowupToEvent),
      ...(closings.data ?? []).map(closingToEvent),
      ...myMeetings.map(meetingToEvent),
    ].filter(
      // A type turned off keeps its cached rows, so filter here too.
      (event): event is CalendarEvent =>
        event !== null && query.kinds.has(event.kind),
    );
  }, [
    tasks.data,
    followups.data,
    closings.data,
    dealFollowups.data,
    meetings.data,
    invitations.data,
    isMine,
    authUserId,
    query.kinds,
  ]);

  const sources = [
    { kind: "task", access: tasksAccess, list: tasks },
    { kind: "followup", access: leadsAccess, list: followups },
    { kind: "followup", access: dealsAccess, list: dealFollowups },
    { kind: "closing", access: dealsAccess, list: closings },
    { kind: "meeting", access: meetingsAccess, list: meetings },
  ] as const;
  const allowedKinds = CALENDAR_KINDS.filter((kind) =>
    sources.some((s) => s.kind === kind && s.access.canAccess),
  );

  return {
    events,
    isPending:
      sources.some((s) => s.access.isPending) ||
      sources.some(
        (s) =>
          query.kinds.has(s.kind) && s.access.canAccess && s.list.isPending,
      ),
    hasError: sources.some((s) => s.list.isError),
    allowedKinds,
  };
}
