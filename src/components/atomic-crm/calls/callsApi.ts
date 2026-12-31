import type { Meeting } from "../types";
import { getSupabaseClient } from "../providers/supabase/supabase";

export type CallMode = "audio" | "video";
export type CallStatus =
  "ringing" | "accepted" | "declined" | "missed" | "cancelled" | "ended";

/** How long a call rings before it counts as missed (matches the database). */
export const RING_SECONDS = 45;

export interface DirectCall {
  id: number;
  tenant_id: number;
  caller_id: string;
  callee_id: string;
  meeting_id: number | null;
  mode: CallMode;
  status: CallStatus;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
}

export interface CallablePerson {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  role_label: string | null;
  tenant_id: number;
  tenant_name: string | null;
}

export const callableName = (person: {
  first_name: string | null;
  last_name: string | null;
  email?: string | null;
}): string =>
  [person.first_name, person.last_name].filter(Boolean).join(" ") ||
  person.email ||
  "A colleague";

const fail = (error: { message?: string } | null, fallback: string): never => {
  throw new Error(error?.message || fallback);
};

const CALL_COLUMNS =
  "id, tenant_id, caller_id, callee_id, meeting_id, mode, status, created_at, answered_at, ended_at";

export async function listCallablePeople(): Promise<CallablePerson[]> {
  const { data, error } = await getSupabaseClient().rpc("crm_callable_people");
  if (error) fail(error, "Could not load the people you can call");
  return (data ?? []) as CallablePerson[];
}

/** Rings `calleeId`; returns the new call's id. */
export async function startDirectCall(
  calleeId: string,
  mode: CallMode,
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_start_direct_call",
    { _callee: calleeId, _mode: mode },
  );
  if (error) fail(error, "Could not start the call");
  return Number(data);
}

/** Accepts or declines; returns the call's resulting status. */
export async function answerDirectCall(
  callId: number,
  accept: boolean,
): Promise<CallStatus> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_answer_direct_call",
    { _call_id: callId, _accept: accept },
  );
  if (error) fail(error, "Could not answer the call");
  return data as CallStatus;
}

export async function endDirectCall(callId: number): Promise<CallStatus> {
  const { data, error } = await getSupabaseClient().rpc("crm_end_direct_call", {
    _call_id: callId,
  });
  if (error) fail(error, "Could not end the call");
  return data as CallStatus;
}

export async function expireDirectCalls(): Promise<void> {
  const { error } = await getSupabaseClient().rpc("crm_expire_direct_calls");
  if (error) fail(error, "Could not update the call");
}

export async function getDirectCall(
  callId: number,
): Promise<DirectCall | null> {
  const { data, error } = await getSupabaseClient()
    .from("direct_calls")
    .select(CALL_COLUMNS)
    .eq("id", callId)
    .maybeSingle();
  if (error) fail(error, "Could not load the call");
  return (data as DirectCall | null) ?? null;
}

/** A call ringing for me right now (e.g. after a page reload), if any. */
export async function findRingingCallFor(
  userId: string,
): Promise<DirectCall | null> {
  const { data, error } = await getSupabaseClient()
    .from("direct_calls")
    .select(CALL_COLUMNS)
    .eq("callee_id", userId)
    .eq("status", "ringing")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) fail(error, "Could not check for calls");
  const call = (data ?? [])[0] as DirectCall | undefined;
  if (!call) return null;
  const ageMs = Date.now() - new Date(call.created_at).getTime();
  if (ageMs < RING_SECONDS * 1000) return call;
  // Too old by this device's clock, which may be wrong: the database decides.
  await expireDirectCalls();
  const current = await getDirectCall(call.id);
  return current?.status === "ringing" ? current : null;
}

export async function getCallMeeting(meetingId: number): Promise<Meeting> {
  const { data, error } = await getSupabaseClient()
    .from("meetings")
    .select("*")
    .eq("id", meetingId)
    .single();
  if (error || !data) fail(error, "Could not open the call");
  return data as Meeting;
}

export async function getPersonName(userId: string): Promise<string> {
  const { data } = await getSupabaseClient()
    .from("sales")
    .select("first_name, last_name, email")
    .eq("user_id", userId)
    .maybeSingle();
  return data ? callableName(data) : "A colleague";
}

/**
 * Live changes to calls I make or receive. Row security limits the stream to
 * the two people on each call. Changes made while the connection was down are
 * not replayed: `onConnected` runs each time it is (re)made, to catch up.
 * Returns the unsubscribe function.
 */
export function subscribeToMyCalls(
  userId: string,
  onChange: (call: DirectCall) => void,
  onConnected: () => void,
): () => void {
  const supabase = getSupabaseClient();
  const channel = supabase
    .channel(`direct-calls:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "direct_calls",
        filter: `callee_id=eq.${userId}`,
      },
      (change) => onChange(change.new as DirectCall),
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "direct_calls",
        filter: `caller_id=eq.${userId}`,
      },
      (change) => onChange(change.new as DirectCall),
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") onConnected();
    });
  return () => {
    void supabase.removeChannel(channel);
  };
}

/** Asks the app-wide call center (mounted in the layout) to ring someone. */
export const START_CALL_EVENT = "groupcrm:start-call";

export interface StartCallDetail {
  calleeId: string;
  calleeName: string;
  mode: CallMode;
}

export function requestCall(detail: StartCallDetail): void {
  window.dispatchEvent(
    new CustomEvent<StartCallDetail>(START_CALL_EVENT, { detail }),
  );
}
