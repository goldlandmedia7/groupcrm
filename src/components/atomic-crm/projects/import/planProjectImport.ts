import type { Project } from "../../types";
import { PROJECT_STAGES, findProjectStage } from "../projectStages";
import type { ParsedProject } from "./parseProjectSheet";

/** Columns a sheet row sets on a project; everything else is left alone. */
export const IMPORTED_FIELDS = [
  "name",
  "site_location",
  "authorities",
  "completed_authorities",
  "permit_expiry_date",
  "start_date",
  "status",
  "current_stage",
  "progress_percent",
  "scope_summary",
] as const;

type ImportedField = (typeof IMPORTED_FIELDS)[number];
export type ImportedValues = Pick<ParsedProject, ImportedField>;

export type ImportAction =
  | { kind: "create"; row: ParsedProject; data: Omit<Project, "id"> }
  | {
      kind: "update";
      row: ParsedProject;
      existing: Project;
      changes: Partial<ImportedValues>;
    }
  | { kind: "unchanged"; row: ParsedProject; existing: Project };

export type ImportPlan = {
  actions: ImportAction[];
  creates: number;
  updates: number;
  unchanged: number;
};

const referenceKey = (reference: string) => reference.trim().toUpperCase();

const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Decides, row by row, whether the sheet creates a project, updates an
 * existing one (matched on its reference within the company) or changes
 * nothing. Re-importing the same sheet therefore never duplicates projects.
 */
export function planProjectImport(
  rows: ParsedProject[],
  existingProjects: Project[],
  tenantId: number,
  now: Date = new Date(),
): ImportPlan {
  const existingByReference = new Map(
    existingProjects
      .filter((project) => project.tenant_id === tenantId)
      .filter((project) => project.reference_no)
      .map((project) => [referenceKey(project.reference_no), project]),
  );

  const actions = rows.map((row): ImportAction => {
    const existing = existingByReference.get(referenceKey(row.reference_no));
    if (!existing) {
      return { kind: "create", row, data: newProject(row, tenantId, now) };
    }
    const changes = changedFields(row, existing);
    return Object.keys(changes).length === 0
      ? { kind: "unchanged", row, existing }
      : { kind: "update", row, existing, changes };
  });

  return {
    actions,
    creates: actions.filter((action) => action.kind === "create").length,
    updates: actions.filter((action) => action.kind === "update").length,
    unchanged: actions.filter((action) => action.kind === "unchanged").length,
  };
}

function changedFields(
  row: ParsedProject,
  existing: Project,
): Partial<ImportedValues> {
  const changes: Partial<ImportedValues> = {};
  for (const field of IMPORTED_FIELDS) {
    if (!sameValue(row[field], existing[field as keyof Project])) {
      (changes as Record<string, unknown>)[field] = row[field];
    }
  }
  return changes;
}

function newProject(
  row: ParsedProject,
  tenantId: number,
  now: Date,
): Omit<Project, "id"> {
  const stage = findProjectStage(row.current_stage);
  const isCompleted = row.status === "completed";
  const timestamp = now.toISOString();
  return {
    tenant_id: tenantId,
    reference_no: row.reference_no,
    name: row.name,
    site_location: row.site_location,
    scope_summary: row.scope_summary,
    authorities: row.authorities,
    completed_authorities: row.completed_authorities,
    permit_expiry_date: row.permit_expiry_date,
    status: row.status,
    current_stage: row.current_stage,
    progress_percent: row.progress_percent,
    contract_value: 0,
    start_date: row.start_date,
    target_completion_date: null,
    milestones: PROJECT_STAGES.map((projectStage, index) => ({
      id: `m-${index + 1}`,
      title: projectStage.label,
      completed: isCompleted || projectStage.order < stage.order,
      due_date: null,
    })),
    daily_logs: [],
    noc_documents: [],
    team_members: [],
    created_at: timestamp,
    updated_at: timestamp,
  };
}
