import { useMemo } from "react";
import { useGetIdentity } from "ra-core";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useActiveTenant } from "@/hooks/useTenant";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { getAuthUserId } from "../providers/commons/canAccess";
import {
  changeTaskStatus,
  listAssignablePeople,
  listPeopleNames,
  listTasks,
  type StatusChange,
  type TaskQuery,
} from "./workApi";
import type { WorkPerson, WorkTask } from "./workTypes";
import { listChecklistProgress } from "./checklistApi";

/** Every task-workspace query lives under this key, refreshed together. */
export const WORK_KEY = ["work"] as const;

const OPERATING_COMPANIES = [
  { id: 1, name: "Goldland" },
  { id: 2, name: "Abbadi Tech" },
  { id: 3, name: "Casavera" },
];

export interface WorkContext {
  userId: string | undefined;
  /** Company selected in the switcher, or null in the group overview. */
  tenantId: number | null;
  /** Company new tasks go to: the selected one, else Goldland. */
  workTenantId: number;
  companies: typeof OPERATING_COMPANIES;
}

export function useWorkContext(): WorkContext {
  const { identity } = useGetIdentity();
  const { tenant } = useActiveTenant();
  const tenantId = tenant?.tenant_id ?? null;
  return {
    userId: getAuthUserId(identity),
    tenantId,
    workTenantId: tenantId ?? 1,
    companies: OPERATING_COMPANIES,
  };
}

/** Refetches every workspace query when tasks, comments or reports change. */
export function useWorkLiveUpdates(): void {
  const queryClient = useQueryClient();
  useRealtimeSync(() => {
    void queryClient.invalidateQueries({ queryKey: WORK_KEY });
  });
}

export function useTasks(query: TaskQuery, enabled = true) {
  return useQuery({
    queryKey: [...WORK_KEY, "tasks", query] as QueryKey,
    queryFn: () => listTasks(query),
    enabled,
    meta: { persist: false },
  });
}

/** Checklist progress for every visible task: one request shared by all cards. */
export function useChecklistProgress() {
  return useQuery({
    queryKey: [...WORK_KEY, "checklist-progress"] as QueryKey,
    queryFn: listChecklistProgress,
    staleTime: 30_000,
    meta: { persist: false },
  });
}

export function useAssignablePeople(tenantId: number) {
  const query = useQuery({
    queryKey: [...WORK_KEY, "people", tenantId] as QueryKey,
    queryFn: () => listAssignablePeople(tenantId),
    staleTime: 60_000,
    meta: { persist: false },
  });
  const names = useQuery({
    queryKey: [...WORK_KEY, "names"] as QueryKey,
    queryFn: listPeopleNames,
    staleTime: 5 * 60_000,
    meta: { persist: false },
  });
  // Everyone's name for display; assignable people add department details.
  const byId = useMemo(
    () =>
      new Map<string, WorkPerson>([
        ...(names.data ?? []).map(
          (person) => [person.user_id, person] as [string, WorkPerson],
        ),
        ...(query.data ?? []).map(
          (person) => [person.user_id, person] as [string, WorkPerson],
        ),
      ]),
    [names.data, query.data],
  );
  return { ...query, people: query.data ?? [], byId };
}

/**
 * Changes a task's status, showing it immediately and rolling back with the
 * server's reason when the database refuses (e.g. approving your own work).
 */
export function useChangeTaskStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ task, change }: { task: WorkTask; change: StatusChange }) =>
      changeTaskStatus(task.id, change),
    onMutate: async ({ task, change }) => {
      await queryClient.cancelQueries({ queryKey: WORK_KEY });
      const snapshot = queryClient.getQueriesData<WorkTask[]>({
        queryKey: [...WORK_KEY, "tasks"],
      });
      queryClient.setQueriesData<WorkTask[]>(
        { queryKey: [...WORK_KEY, "tasks"] },
        (tasks) =>
          tasks?.map((item) =>
            item.id === task.id ? { ...item, status: change.status } : item,
          ),
      );
      return { snapshot };
    },
    onError: (_error, _input, context) => {
      for (const [key, data] of context?.snapshot ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: WORK_KEY }),
  });
}
