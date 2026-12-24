import type { Project, ProjectDocumentNOC } from "../types";
import { permitState } from "./permitState";

export type CheckpointState =
  | "completed"
  | "approved"
  | "under_review"
  | "revision_required"
  | "pending_submission"
  | "expired"
  | "waiting";

export interface AuthorityCheckpoint {
  authority: string;
  state: CheckpointState;
  /** The document the state comes from, when there is one. */
  document?: Pick<ProjectDocumentNOC, "title" | "reference_no">;
}

type CheckpointProject = Pick<
  Project,
  "authorities" | "completed_authorities" | "noc_documents"
>;

const matchesAuthority = (documentAuthority: string, authority: string) => {
  const text = documentAuthority.toLowerCase();
  const code = authority.toLowerCase();
  return (
    text === code ||
    text.includes(`(${code})`) ||
    text.split(/[\s/,()-]+/).includes(code)
  );
};

const documentDate = (document: ProjectDocumentNOC) =>
  document.approval_date ?? document.submission_date ?? "";

/**
 * One row per authority of the project: completed when its completion is
 * recorded, otherwise the status of its latest document, otherwise waiting.
 */
export const authorityCheckpoints = (
  project: CheckpointProject,
): AuthorityCheckpoint[] => {
  const completed = new Set(project.completed_authorities ?? []);
  const documents = project.noc_documents ?? [];
  return [...new Set(project.authorities ?? [])].map((authority) => {
    if (completed.has(authority)) return { authority, state: "completed" };
    const latest = documents
      .filter((document) => matchesAuthority(document.authority, authority))
      .sort((a, b) => documentDate(b).localeCompare(documentDate(a)))[0];
    return latest
      ? {
          authority,
          state: latest.status,
          document: { title: latest.title, reference_no: latest.reference_no },
        }
      : { authority, state: "waiting" };
  });
};

export type UpcomingKind = "milestone" | "permit" | "document" | "handover";

export interface UpcomingDate {
  kind: UpcomingKind;
  label: string;
  date: string;
  /** Before today. */
  isPast: boolean;
}

type UpcomingProject = Pick<
  Project,
  | "milestones"
  | "permit_expiry_date"
  | "noc_documents"
  | "target_completion_date"
>;

const toDay = (value: string) => value.slice(0, 10);

/**
 * The dates that matter next: the next open milestone, the permit expiry,
 * document expiries and the target handover, soonest first.
 */
export const upcomingDates = (
  project: UpcomingProject,
  now: Date = new Date(),
  limit = 4,
): UpcomingDate[] => {
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  const items: Omit<UpcomingDate, "isPast">[] = [];

  const nextMilestone = (project.milestones ?? []).find(
    (milestone) => !milestone.completed && milestone.due_date,
  );
  if (nextMilestone?.due_date) {
    items.push({
      kind: "milestone",
      label: nextMilestone.title,
      date: toDay(nextMilestone.due_date),
    });
  }
  if (
    permitState(project.permit_expiry_date, now) &&
    project.permit_expiry_date
  ) {
    items.push({
      kind: "permit",
      label: "Permit expires",
      date: toDay(project.permit_expiry_date),
    });
  }
  for (const document of project.noc_documents ?? []) {
    if (document.expiry_date) {
      items.push({
        kind: "document",
        label: `${document.title} expires`,
        date: toDay(document.expiry_date),
      });
    }
  }
  if (project.target_completion_date) {
    items.push({
      kind: "handover",
      label: "Target handover",
      date: toDay(project.target_completion_date),
    });
  }

  return items
    .filter((item) => !Number.isNaN(new Date(item.date).getTime()))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit)
    .map((item) => ({ ...item, isPast: item.date < today }));
};
