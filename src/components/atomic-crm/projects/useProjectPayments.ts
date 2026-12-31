import { useMemo } from "react";
import { useGetList, type Identifier } from "ra-core";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import type { ProjectPayments } from "../types";

/** As many as the projects list loads. */
const PAGE_SIZE = 1000;

/**
 * Contract, paid, balance and payment due per project, for one project or all.
 * The database leaves out projects whose invoices the person may not see, so a
 * missing entry means "unknown", never "nothing paid".
 */
export function useProjectPayments(
  projectId?: Identifier,
): ReadonlyMap<string, ProjectPayments> {
  const { data, refetch } = useGetList<ProjectPayments>("project_payments", {
    pagination: { page: 1, perPage: PAGE_SIZE },
    sort: { field: "id", order: "DESC" },
    filter: projectId === undefined ? {} : { id: projectId },
  });
  useRealtimeSync(() => {
    refetch();
  });
  return useMemo(
    () => new Map((data ?? []).map((row) => [String(row.id), row])),
    [data],
  );
}
