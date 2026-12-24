import type { Project } from "../types";

export type ProjectStatus = Project["status"];

export const PROJECT_STATUSES: ReadonlyArray<{
  id: ProjectStatus;
  label: string;
}> = [
  { id: "in_progress", label: "In progress" },
  { id: "delayed", label: "Delayed" },
  { id: "on_hold", label: "On hold" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
];

export const projectStatusLabel = (status: ProjectStatus): string =>
  PROJECT_STATUSES.find((s) => s.id === status)?.label ?? status;

const COMPANY_NAMES: Record<number, string> = {
  1: "Goldland",
  2: "Abbadi Tech",
  3: "Casavera",
};

export const projectCompanyName = (tenantId: number): string =>
  COMPANY_NAMES[tenantId] ?? `Company ${tenantId}`;

const isClosed = (project: Pick<Project, "status">) =>
  project.status === "completed" || project.status === "cancelled";

/** Past its target date and still open. */
export const isProjectOverdue = (
  project: Pick<Project, "status" | "target_completion_date">,
  now: Date = new Date(),
): boolean => {
  if (!project.target_completion_date || isClosed(project)) return false;
  const due = new Date(`${project.target_completion_date}T23:59:59`);
  return !Number.isNaN(due.getTime()) && due < now;
};

/** "2026-12-01" (or a timestamp) as "1 Dec 2026"; other text is returned as is. */
export const formatProjectDate = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
};
