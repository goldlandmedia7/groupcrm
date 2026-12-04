export interface ProjectStageDefinition {
  id: string;
  order: number;
  label: string;
  shortLabel: string;
  description: string;
  progressPercent: number;
  badgeClass: string;
}

export const PROJECT_STAGES: ProjectStageDefinition[] = [
  {
    id: "new_project",
    order: 1,
    label: "New Project",
    shortLabel: "New",
    description:
      "Project initiated after deal confirmation and initial payment.",
    progressPercent: 10,
    badgeClass: "bg-slate-500/10 text-slate-400 border-slate-500/30",
  },
  {
    id: "site_visited",
    order: 2,
    label: "Site Visited",
    shortLabel: "Site Visit",
    description:
      "On-site survey, measurements, and existing condition check completed.",
    progressPercent: 22,
    badgeClass: "bg-sky-500/10 text-sky-400 border-sky-500/30",
  },
  {
    id: "drawings_prepared",
    order: 3,
    label: "Drawings Prepared",
    shortLabel: "Drawings",
    description:
      "Architectural, MEP, and technical submission drawings finalized.",
    progressPercent: 36,
    badgeClass: "bg-indigo-500/10 text-indigo-400 border-indigo-500/30",
  },
  {
    id: "submitted",
    order: 4,
    label: "Submitted",
    shortLabel: "Submitted",
    description:
      "Drawings and documents submitted to authority or developer portal.",
    progressPercent: 50,
    badgeClass: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  },
  {
    id: "comments_received",
    order: 5,
    label: "Comments Received",
    shortLabel: "Comments",
    description:
      "Authority review comments received; technical revisions in progress.",
    progressPercent: 62,
    badgeClass: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  },
  {
    id: "approved",
    order: 6,
    label: "Approved",
    shortLabel: "Approved",
    description: "Authority approval issued; client can start work on site.",
    progressPercent: 75,
    badgeClass: "bg-teal-500/10 text-teal-400 border-teal-500/30",
  },
  {
    id: "inspection",
    order: 7,
    label: "Inspection",
    shortLabel: "Inspection",
    description:
      "Physical work executed on site; authority engineers conducting inspection.",
    progressPercent: 88,
    badgeClass: "bg-orange-500/10 text-orange-400 border-orange-500/30",
  },
  {
    id: "completed",
    order: 8,
    label: "Completed",
    shortLabel: "Completed",
    description: "Final authority inspection passed and project handed over.",
    progressPercent: 100,
    badgeClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  },
];

export const PROJECT_STAGE_LABELS = PROJECT_STAGES.map((s) => s.label);

export function findProjectStage(
  stageName?: string | null,
): ProjectStageDefinition {
  if (!stageName) return PROJECT_STAGES[0];
  const normalized = stageName.trim().toLowerCase();
  const exact = PROJECT_STAGES.find(
    (s) =>
      s.label.toLowerCase() === normalized || s.id.toLowerCase() === normalized,
  );
  if (exact) return exact;

  // Map legacy stage strings gracefully
  if (normalized.includes("site visit")) return PROJECT_STAGES[1];
  if (normalized.includes("drawing") || normalized.includes("concept"))
    return PROJECT_STAGES[2];
  if (normalized.includes("submi") || normalized.includes("material approval"))
    return PROJECT_STAGES[3];
  if (normalized.includes("comment") || normalized.includes("revision"))
    return PROJECT_STAGES[4];
  if (normalized.includes("approv") || normalized.includes("work assignment"))
    return PROJECT_STAGES[5];
  if (normalized.includes("inspection") || normalized.includes("execution"))
    return PROJECT_STAGES[6];
  if (normalized.includes("complet") || normalized.includes("handover"))
    return PROJECT_STAGES[7];

  return PROJECT_STAGES[0];
}
