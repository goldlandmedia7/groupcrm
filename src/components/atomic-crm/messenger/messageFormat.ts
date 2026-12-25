import type { Message } from "../types";

/** Messages from one person closer together than this share one header. */
export const GROUP_WINDOW_MS = 5 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const daysBetween = (earlier: Date, later: Date): number =>
  Math.round((startOfDay(later) - startOfDay(earlier)) / DAY_MS);

/** "Today", "Yesterday", or a short date for the divider above a day. */
export const dayLabel = (iso: string, now: Date = new Date()): string => {
  const date = new Date(iso);
  const days = daysBetween(date, now);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-AE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  });
};

export const messageTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString("en-AE", {
    hour: "2-digit",
    minute: "2-digit",
  });

/** Compact time for the chat list: a time today, else a day or a date. */
export const listTime = (
  iso: string | undefined,
  now: Date = new Date(),
): string => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const days = daysBetween(date, now);
  if (days <= 0) return messageTime(iso);
  if (days === 1) return "Yesterday";
  if (days < 7) return date.toLocaleDateString("en-AE", { weekday: "short" });
  return date.toLocaleDateString("en-AE", { day: "numeric", month: "short" });
};

export interface ThreadItem {
  message: Message;
  /** First message of its day: show the day divider above it. */
  startsDay: boolean;
  /** First of a run by the same sender: show name, avatar and time. */
  startsGroup: boolean;
  isMine: boolean;
}

/** Decides where day dividers and sender headers go. */
export const buildThread = (
  messages: Message[],
  myUserId: string | undefined,
): ThreadItem[] =>
  messages.map((message, index) => {
    const previous = messages[index - 1];
    const startsDay =
      !previous ||
      new Date(previous.created_at).toDateString() !==
        new Date(message.created_at).toDateString();
    const startsGroup =
      startsDay ||
      String(previous.sender_id) !== String(message.sender_id) ||
      new Date(message.created_at).getTime() -
        new Date(previous.created_at).getTime() >
        GROUP_WINDOW_MS;
    return {
      message,
      startsDay,
      startsGroup,
      isMine: Boolean(myUserId) && String(message.sender_id) === myUserId,
    };
  });

export type TextPart = { kind: "text" | "link"; value: string };

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+/gi;
// Punctuation that usually ends a sentence rather than the address.
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

/** Splits message text so web addresses can be shown as links. */
export const linkifyText = (text: string): TextPart[] => {
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const url = match[0].replace(TRAILING_PUNCTUATION, "");
    if (start > cursor)
      parts.push({ kind: "text", value: text.slice(cursor, start) });
    parts.push({ kind: "link", value: url });
    cursor = start + url.length;
  }
  if (cursor < text.length)
    parts.push({ kind: "text", value: text.slice(cursor) });
  return parts;
};
