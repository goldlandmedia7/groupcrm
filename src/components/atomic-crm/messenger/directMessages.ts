import type { Conversation, Sale } from "../types";

export const memberName = (
  sale: Pick<Sale, "first_name" | "last_name" | "email">,
) =>
  `${sale.first_name ?? ""} ${sale.last_name ?? ""}`.trim() ||
  sale.email ||
  "Team member";

export const memberInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";

/** Members whose name or email contains every word of the query. */
export const filterMembers = (members: Sale[], query: string): Sale[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return members;
  return members.filter((sale) => {
    const haystack = `${memberName(sale)} ${sale.email ?? ""}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
};

/** Key of a direct message partner within one company. */
export const dmPartnerKey = (tenantId: number, userId: string) =>
  `${tenantId}:${userId}`;

/** Most recently active first; conversations never written in go last. */
export const byLatestActivity = (a: Conversation, b: Conversation): number =>
  (b.last_message_at ?? b.created_at ?? "").localeCompare(
    a.last_message_at ?? a.created_at ?? "",
  );
