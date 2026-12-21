import { useQuery } from "@tanstack/react-query";
import { getSupabaseClient } from "../providers/supabase/supabase";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { permissionName } from "./permissionNames";

/** An everyday task staff can request ("See quotations"), from access_tasks. */
export interface AccessTask {
  task_key: string;
  label: string;
  area: string;
  /** Every permission key approving the task grants, task_key included. */
  includes: string[];
  sort_order: number;
}

type Held = ReadonlyArray<{ tenant_id: number | null; permission_key: string }>;

export const fetchAccessTasks = async (): Promise<AccessTask[]> => {
  const { data, error } = await getSupabaseClient()
    .from("access_tasks")
    .select("task_key,label,area,includes,sort_order")
    .order("sort_order");
  if (error) throw new Error(error.message);
  return (data ?? []) as AccessTask[];
};

/** The task catalogue; it changes only with a release, so it is cached. */
export const useAccessTasks = (): AccessTask[] => {
  const { data } = useQuery({
    queryKey: ["access-tasks"],
    queryFn: fetchAccessTasks,
    enabled: isSupabaseBackendAvailable(),
    staleTime: 60 * 60 * 1000,
  });
  return data ?? [];
};

/**
 * Tasks worth offering in one company: those the person does not fully have.
 * A group-level grant (tenant null) counts in every company.
 */
export const tasksToRequest = (
  tasks: readonly AccessTask[],
  held: Held,
  tenantId: number,
): AccessTask[] => {
  const owned = new Set(
    held
      .filter(
        (row) => row.tenant_id == null || Number(row.tenant_id) === tenantId,
      )
      .map((row) => row.permission_key),
  );
  return tasks.filter((task) => task.includes.some((key) => !owned.has(key)));
};

/** Tasks grouped by area, keeping catalogue order. */
export const groupByArea = (
  tasks: readonly AccessTask[],
): Array<{ area: string; tasks: AccessTask[] }> => {
  const groups = new Map<string, AccessTask[]>();
  for (const task of tasks) {
    groups.set(task.area, [...(groups.get(task.area) ?? []), task]);
  }
  return [...groups].map(([area, items]) => ({ area, tasks: items }));
};

/** What a request asked for, in plain words: the task, else the permission. */
export const requestedAccessLabel = (
  key: string,
  tasks: readonly AccessTask[],
): string =>
  tasks.find((task) => task.task_key === key)?.label ?? permissionName(key);
