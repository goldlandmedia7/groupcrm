import type { ProjectNoteKind, ProjectReviewStatus } from "../../types";

/** Same limit as the database check on project_notes.text. */
export const MAX_NOTE_LENGTH = 5000;

export const NOTE_KIND_LABELS: Record<ProjectNoteKind, string> = {
  comment: "Comment",
  review: "Review",
};

export const REVIEW_STATUSES: {
  id: ProjectReviewStatus;
  label: string;
  className: string;
}[] = [
  {
    id: "on_track",
    label: "On track",
    className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30",
  },
  {
    id: "needs_attention",
    label: "Needs attention",
    className: "bg-amber-500/10 text-amber-600 border-amber-500/30",
  },
  {
    id: "at_risk",
    label: "At risk",
    className: "bg-red-500/10 text-red-600 border-red-500/30",
  },
];

export const reviewStatusOf = (id: ProjectReviewStatus | null | undefined) =>
  REVIEW_STATUSES.find((status) => status.id === id);

export type NoteDraft = {
  kind: ProjectNoteKind;
  review_status: ProjectReviewStatus | null;
  text: string;
};

/** Returns the reason the draft cannot be saved, or null when it can. */
export function noteDraftError(draft: NoteDraft): string | null {
  const text = draft.text.trim();
  if (!text) return "Write something before posting.";
  if (text.length > MAX_NOTE_LENGTH) {
    return `Keep it under ${MAX_NOTE_LENGTH} characters.`;
  }
  if (draft.kind === "review" && !draft.review_status) {
    return "Choose how the project is doing.";
  }
  return null;
}

/** What is sent to the database: a comment never carries a verdict. */
export const cleanDraft = (draft: NoteDraft): NoteDraft => ({
  kind: draft.kind,
  review_status: draft.kind === "review" ? draft.review_status : null,
  text: draft.text.trim(),
});
