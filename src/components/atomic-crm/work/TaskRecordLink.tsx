import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { FolderKanban, Target } from "lucide-react";
import { getSupabaseClient } from "../providers/supabase/supabase";
import type { WorkTask } from "./workTypes";

type RecordKind = "project" | "lead";

interface LinkedRecord {
  kind: RecordKind;
  id: number;
}

/** The record a task belongs to: its project, else the lead it came from. */
export const taskRecord = (
  task: Pick<WorkTask, "project_id" | "deal_id">,
): LinkedRecord | null => {
  if (task.project_id) return { kind: "project", id: task.project_id };
  if (task.deal_id) return { kind: "lead", id: task.deal_id };
  return null;
};

const TABLE: Record<RecordKind, string> = {
  project: "projects",
  lead: "deals",
};
const ROUTE: Record<RecordKind, string> = {
  project: "/projects",
  lead: "/deals",
};
const FALLBACK: Record<RecordKind, string> = {
  project: "Project",
  lead: "Lead",
};

async function loadRecordName(record: LinkedRecord): Promise<string | null> {
  const columns = record.kind === "project" ? "name, reference_no" : "name";
  const { data, error } = await getSupabaseClient()
    .from(TABLE[record.kind])
    .select(columns)
    .eq("id", record.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { name?: string; reference_no?: string | null } | null;
  if (!row?.name) return null;
  return row.reference_no ? `${row.reference_no} · ${row.name}` : row.name;
}

/** The name of the task's project or lead; null while loading or hidden. */
function useRecordName(record: LinkedRecord | null) {
  return useQuery({
    queryKey: ["task-record-name", record?.kind, record?.id],
    queryFn: () => loadRecordName(record!),
    enabled: record !== null,
    staleTime: 5 * 60_000,
    retry: false,
    meta: { persist: false },
  });
}

interface TaskRecordLinkProps {
  task: Pick<WorkTask, "project_id" | "deal_id">;
  /** Plain text for places that are already clickable, such as a task card. */
  asText?: boolean;
}

export function TaskRecordLink({ task, asText = false }: TaskRecordLinkProps) {
  const record = taskRecord(task);
  const name = useRecordName(record).data;
  if (!record) return null;

  const Icon = record.kind === "project" ? FolderKanban : Target;
  // Without access to the record the name stays hidden; say what it is.
  const label = name ?? `${FALLBACK[record.kind]} #${record.id.toString()}`;
  const content = (
    <>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">
        {record.kind === "lead" && name ? `Lead: ${label}` : label}
      </span>
    </>
  );

  if (asText) {
    return (
      <span
        className="inline-flex min-w-0 max-w-full items-center gap-1"
        title={label}
      >
        {content}
      </span>
    );
  }
  return (
    <Link
      to={`${ROUTE[record.kind]}/${record.id}/show`}
      className="inline-flex min-w-0 max-w-full items-center gap-1 text-primary hover:underline"
    >
      {content}
    </Link>
  );
}
