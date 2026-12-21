import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  emailToCheck,
  findDuplicates,
  hasSomethingToCheck,
  phoneToCheck,
  type DuplicateQuery,
} from "./duplicateApi";

const TYPING_PAUSE_MS = 400;

/** Waits until the person stops typing before looking anything up. */
function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/**
 * Leads and contacts that already use this phone or email. Advisory only: an
 * error leaves `matches` empty so saving is never blocked by the check.
 */
export function useDuplicateCheck(query: DuplicateQuery) {
  const normalized: DuplicateQuery = {
    tenantId: query.tenantId,
    phone: phoneToCheck(query.phone),
    email: emailToCheck(query.email),
    excludeType: query.excludeType,
    excludeId: query.excludeId ?? null,
  };
  const settled = useSettled(JSON.stringify(normalized), TYPING_PAUSE_MS);
  const settledQuery = JSON.parse(settled) as DuplicateQuery;

  const result = useQuery({
    queryKey: ["duplicate-check", settledQuery],
    queryFn: () => findDuplicates(settledQuery),
    enabled: hasSomethingToCheck(settledQuery),
    staleTime: 15_000,
    retry: false,
  });

  return {
    matches: hasSomethingToCheck(settledQuery) ? (result.data ?? []) : [],
    isChecking: result.isFetching,
  };
}
