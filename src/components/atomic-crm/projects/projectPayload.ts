import type { Project } from "../types";
import { PROJECT_STAGES, findProjectStage } from "./projectStages";

export function createProjectPayload({
  name,
  referenceNo = "",
  tenantId,
  stageId,
  contractValue,
  targetDate,
  siteLocation,
  scopeSummary,
  engineerId,
  now = new Date(),
}: {
  name: string;
  /** Typed reference, e.g. GLP-04-JAN-2026; empty: numbered automatically. */
  referenceNo?: string;
  tenantId: number;
  stageId: string;
  contractValue: number;
  targetDate: string;
  siteLocation: string;
  scopeSummary: string;
  engineerId?: number;
  now?: Date;
}): Omit<Project, "id" | "reference_no"> & { reference_no?: string } {
  const stage = findProjectStage(stageId);
  if (!stage) throw new Error("Select a valid project stage");

  // Without a typed reference, the database assigns GL-PRJ-2026-001 so
  // numbers are sequential and unique per company and year.
  const today = now.toISOString().slice(0, 10);

  return {
    name: name.trim(),
    ...(referenceNo.trim() ? { reference_no: referenceNo.trim() } : {}),
    tenant_id: tenantId,
    ...(engineerId === undefined ? {} : { engineer_id: engineerId }),
    status: stage.id === "completed" ? "completed" : "in_progress",
    current_stage: stage.label,
    progress_percent: stage.progressPercent,
    contract_value: contractValue,
    start_date: today,
    target_completion_date: targetDate,
    site_location: siteLocation || "Dubai, UAE",
    scope_summary: scopeSummary || "Project delivery and authority approvals.",
    milestones: PROJECT_STAGES.map((projectStage, index) => ({
      id: `m-${index + 1}`,
      title: projectStage.label,
      completed: projectStage.order < stage.order || stage.id === "completed",
      due_date: targetDate,
    })),
    daily_logs: [],
    noc_documents: [],
    team_members: [],
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  };
}

/** Database fields an edit can change. */
export type ProjectEditPatch = Partial<
  Pick<
    Project,
    | "name"
    | "reference_no"
    | "contract_value"
    | "start_date"
    | "target_completion_date"
    | "status"
    | "site_location"
    | "scope_summary"
  > & { engineer_id: number | null }
>;

/**
 * Only the fields that actually changed, so an edit never overwrites a
 * colleague's change to another field (daily logs, milestones, documents).
 */
export function projectEditPatch(
  project: Project,
  values: {
    name: string;
    /** Blank keeps the current reference. */
    referenceNo?: string;
    contractValue: number;
    startDate: string;
    targetDate: string;
    status: Project["status"];
    leadId: number | null;
    siteLocation: string;
    scopeSummary: string;
  },
): ProjectEditPatch {
  const referenceNo = values.referenceNo?.trim() ?? "";
  const next: ProjectEditPatch = {
    name: values.name.trim(),
    ...(referenceNo ? { reference_no: referenceNo } : {}),
    contract_value: values.contractValue,
    start_date: values.startDate || null,
    target_completion_date: values.targetDate || null,
    status: values.status,
    engineer_id: values.leadId,
    site_location: values.siteLocation.trim(),
    scope_summary: values.scopeSummary.trim(),
  };
  const current: Record<string, unknown> = {
    ...project,
    contract_value: Number(project.contract_value ?? 0),
    engineer_id:
      project.engineer_id == null ? null : Number(project.engineer_id),
  };
  return Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) => (current[key] ?? "") !== (value ?? ""),
    ),
  ) as ProjectEditPatch;
}
