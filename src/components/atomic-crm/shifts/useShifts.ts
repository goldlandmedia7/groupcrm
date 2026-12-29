import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotify } from "ra-core";
import { WORK_KEY } from "../work/useWorkData";
import {
  getOpenShift,
  listShifts,
  runClockAction,
  type ClockAction,
} from "./shiftApi";

/** Under WORK_KEY, so My Day's live updates refresh shifts too. */
export const SHIFT_KEY = [...WORK_KEY, "shifts"] as const;

/** The current time, moving every `everyMs` while active. */
export function useNow(isActive: boolean, everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!isActive) return;
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [isActive, everyMs]);
  return now;
}

export function useOpenShift(userId: string | undefined) {
  return useQuery({
    queryKey: [...SHIFT_KEY, "open", userId],
    queryFn: () => getOpenShift(userId as string),
    enabled: !!userId,
    refetchInterval: 5 * 60_000,
    meta: { persist: false },
  });
}

export function useDayShifts(tenantId: number | null, day: string) {
  return useQuery({
    queryKey: [...SHIFT_KEY, "day", tenantId, day],
    queryFn: () => listShifts(tenantId, day),
    meta: { persist: false },
  });
}

const DONE_MESSAGES: Record<ClockAction["type"], string> = {
  in: "Clocked in",
  work: "Work time started",
  break: "Break started",
  out: "Clocked out. Your hours are saved.",
};

export function useClockAction() {
  const notify = useNotify();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: runClockAction,
    onSuccess: (_data, action) =>
      notify(DONE_MESSAGES[action.type], { type: "success" }),
    onError: (error) => notify(error.message, { type: "error" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: SHIFT_KEY }),
  });
}
