import { Check, Heart, Star, ThumbsUp, type LucideIcon } from "lucide-react";
import type { MessageReaction } from "../types";

export const REACTIONS: Array<{
  key: string;
  label: string;
  icon: LucideIcon;
  color: string;
}> = [
  { key: "like", label: "Like", icon: ThumbsUp, color: "text-primary" },
  { key: "check", label: "Done", icon: Check, color: "text-emerald-500" },
  { key: "star", label: "Important", icon: Star, color: "text-amber-500" },
  { key: "love", label: "Love", icon: Heart, color: "text-rose-500" },
];

export const reactionMeta = (key: string) =>
  REACTIONS.find((reaction) => reaction.key === key) ?? {
    key,
    label: key,
    icon: Star,
    color: "text-amber-500",
  };

/**
 * Adds or removes one person's reaction, as crm_toggle_message_reaction does,
 * so the count changes at once. Applying it twice restores the original.
 */
export function applyReaction(
  reactions: MessageReaction[],
  emoji: string,
  userId: string,
): MessageReaction[] {
  const current = reactions.find((reaction) => reaction.emoji === emoji);
  if (!current) return [...reactions, { emoji, count: 1, users: [userId] }];
  const others = current.users.filter((id) => String(id) !== userId);
  const users =
    others.length === current.users.length ? [...others, userId] : others;
  return reactions
    .map((reaction) =>
      reaction === current ? { emoji, count: users.length, users } : reaction,
    )
    .filter((reaction) => reaction.users.length > 0);
}
