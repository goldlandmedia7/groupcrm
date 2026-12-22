import type { ImportFailure } from "../misc/usePapaParse";

type ReasonGroup = { message: string; lines: number[] };

/** Same reason, one entry: 59 rows refused for one cause read as one problem. */
export const groupFailures = (failures: ImportFailure[]): ReasonGroup[] => {
  const byMessage = new Map<string, number[]>();
  for (const { line, message } of failures) {
    byMessage.set(message, [...(byMessage.get(message) ?? []), line]);
  }
  return [...byMessage.entries()]
    .map(([message, lines]) => ({ message, lines }))
    .sort((a, b) => b.lines.length - a.lines.length);
};
