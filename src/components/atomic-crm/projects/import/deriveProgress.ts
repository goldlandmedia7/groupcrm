import type { Project } from "../../types";

/** Stage ids of PROJECT_STAGES (projectStages.ts). */
type StageId =
  | "new_project"
  | "drawings_prepared"
  | "submitted"
  | "comments_received"
  | "approved"
  | "inspection"
  | "completed";

export type DerivedProgress = {
  status: Project["status"];
  stageId: StageId;
};

// cancelled, canceled, canclled, CANCEL
const CANCELLED = /\bcanc(e?l+e?d|el)\b/i;
const ON_HOLD = /\bhold\b/i;
const EXPIRED = /\bexpired\b/i;
// "inspection pending", "Pending for inspection", "COMPLETION PENDING",
// "PENDING FINAL COMPLETION", "TRAKHEES COMPLETION- PEDING", "RE- inspection"
const PEND = "(pending|peding|pdg|pndg|waiting|waitng)";
const COMPLETION = "(completion|competion)";
const INSPECTION_OR_COMPLETION_PENDING = new RegExp(
  `inspection|${COMPLETION}[^,;]*?${PEND}|${PEND}[^,;]*?${COMPLETION}`,
  "i",
);
const COMMENTS = /\bcomments?\b|\brevision\b|\bresubmitted\b/i;
const SUBMITTED = /\bsubmi|\bsbmtd\b/i;
const APPROVED = /\bapprov/i;
const NOT_DONE = /\bnot\s+(completed|competed|complete)\b/i;
const DONE = /\b(completed|competed|ccompleted|complete)\b/i;
const PENDING_ANYTHING = new RegExp(`\\b${PEND}\\b`, "i");
const DRAWINGS_IN_PROGRESS =
  /drawings?\s+(under preparation|started|send|sent)/i;

/**
 * Status and stage from the sheet's free-text note.
 *
 * Checked from the most specific to the most general, so a note that mentions
 * both an approval and a pending inspection lands on the later step.
 */
export function deriveProgress(note: string): DerivedProgress {
  const text = note.trim();
  if (!text) return { status: "in_progress", stageId: "new_project" };

  if (CANCELLED.test(text)) {
    return { status: "cancelled", stageId: "new_project" };
  }

  const stageId = deriveStage(text);
  if (ON_HOLD.test(text)) return { status: "on_hold", stageId };
  if (EXPIRED.test(text)) return { status: "delayed", stageId };
  if (stageId === "completed") return { status: "completed", stageId };
  return { status: "in_progress", stageId };
}

function deriveStage(text: string): StageId {
  if (INSPECTION_OR_COMPLETION_PENDING.test(text)) return "inspection";
  if (COMMENTS.test(text)) return "comments_received";
  if (SUBMITTED.test(text)) return "submitted";
  if (APPROVED.test(text)) return "approved";
  if (DONE.test(text) && !NOT_DONE.test(text) && !PENDING_ANYTHING.test(text)) {
    return "completed";
  }
  if (DRAWINGS_IN_PROGRESS.test(text)) return "drawings_prepared";
  return "new_project";
}
