import type { Conversation } from "../types";

export interface DiscussionRecordLink {
  /** "lead" or "project", for the opening line. */
  noun: "lead" | "project";
  /** Visible link text, e.g. "View lead". */
  label: string;
  to: string;
}

/**
 * The record a chat discusses, for the "View lead ›" / "View project ›" link.
 * A converted lead's chat points at the project it became.
 */
export function discussionRecordLink(
  conversation: Conversation | undefined,
): DiscussionRecordLink | null {
  if (!conversation) return null;
  if (conversation.discussion_project_id != null) {
    return {
      noun: "project",
      label: "View project",
      to: `/projects/${conversation.discussion_project_id}/show`,
    };
  }
  if (conversation.discussion_deal_id != null) {
    return {
      noun: "lead",
      label: "View lead",
      to: `/deals/${conversation.discussion_deal_id}/show`,
    };
  }
  return null;
}

/** "Lead: Muhammad" -> "Muhammad": the record's own name for the opening line. */
export const discussionSubject = (conversation: Conversation): string =>
  (conversation.name ?? "").replace(/^(Lead|Project):\s*/, "") || "this record";
