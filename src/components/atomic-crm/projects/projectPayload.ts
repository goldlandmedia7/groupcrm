import type { Project } from "../types";
import { PROJECT_STAGES, findProjectStage } from "./projectStages";

export function createProjectPayload({
  name,
  tenantId,
  stageId,
  contractValue,
  targetDate,
  siteLocation,
  scopeSummary,
  engineerId,
  now = new Date(),
  referenceNumber = Math.floor(100 + Math.random() * 900),
}: {
  name: string;
  tenantId: number;
  stageId: string;
  contractValue: number;
  targetDate: string;
  siteLocation: string;
  scopeSummary: string;
  engineerId?: number;
  now?: Date;
  referenceNumber?: number;
}): Omit<Project, "id"> {
  const stage = findProjectStage(stageId);
  if (!stage) throw new Error("Select a valid project stage");

  const companyPrefix = tenantId === 1 ? "GL" : tenantId === 2 ? "AT" : "CV";
  const today = now.toISOString().slice(0, 10);

  return {
    reference_no: `${companyPrefix}-PRJ-${now.getFullYear()}-${referenceNumber}`,
    name: name.trim(),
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
