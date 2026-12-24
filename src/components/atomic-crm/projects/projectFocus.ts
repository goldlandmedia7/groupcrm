import type { Project } from "../types";
import { permitState } from "./permitState";
import { isProjectOverdue } from "./projectStatus";

/** A project still being worked on: not completed and not cancelled. */
export const isOpenProject = (project: Pick<Project, "status">): boolean =>
  project.status !== "completed" && project.status !== "cancelled";

/** Authorities a project still waits on: listed, but no completion yet. */
export const pendingAuthorities = (
  project: Pick<Project, "authorities" | "completed_authorities">,
): string[] => {
  const completed = new Set(project.completed_authorities ?? []);
  return (project.authorities ?? []).filter(
    (authority) => !completed.has(authority),
  );
};

export interface AuthorityCount {
  authority: string;
  count: number;
}

/** Open projects waiting on each authority, most first (ties by name). */
export const pendingByAuthority = (projects: Project[]): AuthorityCount[] => {
  const counts = new Map<string, number>();
  for (const project of projects) {
    if (!isOpenProject(project)) continue;
    for (const authority of new Set(pendingAuthorities(project))) {
      counts.set(authority, (counts.get(authority) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([authority, count]) => ({ authority, count }))
    .sort(
      (a, b) => b.count - a.count || a.authority.localeCompare(b.authority),
    );
};

export const WATCH_ITEMS = [
  {
    id: "overdue",
    label: "Handover overdue",
    detail: "Past the target handover date",
  },
  {
    id: "permit_expired",
    label: "Permit expired",
    detail: "Renew before work continues",
  },
  {
    id: "permit_expiring",
    label: "Permit expiring",
    detail: "Within the next 30 days",
  },
  {
    id: "no_lead",
    label: "No project lead",
    detail: "Nobody is responsible yet",
  },
] as const;

export type WatchId = (typeof WATCH_ITEMS)[number]["id"];

/** What the insights panels can narrow the project list to. */
export type ProjectFocus =
  { kind: "authority"; authority: string } | { kind: "watch"; id: WatchId };

const matchesWatch = (project: Project, id: WatchId, now: Date): boolean => {
  if (!isOpenProject(project)) return false;
  switch (id) {
    case "overdue":
      return isProjectOverdue(project, now);
    case "permit_expired":
      return permitState(project.permit_expiry_date, now) === "expired";
    case "permit_expiring":
      return permitState(project.permit_expiry_date, now) === "expiring";
    case "no_lead":
      return project.engineer_id == null;
  }
};

export const matchesFocus = (
  project: Project,
  focus: ProjectFocus,
  now: Date = new Date(),
): boolean =>
  focus.kind === "authority"
    ? isOpenProject(project) &&
      pendingAuthorities(project).includes(focus.authority)
    : matchesWatch(project, focus.id, now);

export const watchCounts = (
  projects: Project[],
  now: Date = new Date(),
): Record<WatchId, number> => {
  const counts = Object.fromEntries(
    WATCH_ITEMS.map((item) => [item.id, 0]),
  ) as Record<WatchId, number>;
  for (const project of projects) {
    for (const item of WATCH_ITEMS) {
      if (matchesWatch(project, item.id, now)) counts[item.id] += 1;
    }
  }
  return counts;
};

export const focusLabel = (focus: ProjectFocus): string =>
  focus.kind === "authority"
    ? `Waiting on ${focus.authority}`
    : (WATCH_ITEMS.find((item) => item.id === focus.id)?.label ?? "");
