import { useCallback, useEffect, useState } from "react";
import { listAccessRequests, subscribeToAccessRequests } from "./lifecycleApi";

/**
 * How many access requests are waiting for this administrator's decision:
 * pending, and not their own (nobody decides their own request). Row-level
 * security already limits the list to companies they manage. Stays current
 * as requests arrive or are decided, so the Requests tab can show a badge.
 */
export function usePendingRequestCount(actorUserId: string): number {
  const [count, setCount] = useState(0);

  const load = useCallback(async () => {
    if (!actorUserId) return;
    try {
      const requests = await listAccessRequests();
      setCount(
        requests.filter(
          (request) =>
            request.status === "pending" &&
            request.requester_user_id !== actorUserId,
        ).length,
      );
    } catch {
      // The badge is a hint; the Requests tab shows the real error.
      setCount(0);
    }
  }, [actorUserId]);

  useEffect(() => {
    void load();
    return subscribeToAccessRequests(() => void load());
  }, [load]);

  return count;
}
