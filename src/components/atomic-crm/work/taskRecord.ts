import type { WorkTask } from "./workTypes";

export type RecordKind = "project" | "lead";

export interface LinkedRecord {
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
