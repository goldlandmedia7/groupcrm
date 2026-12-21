/**
 * Reading the free-text cells of a project sheet: authority lists and dates.
 *
 * The sheets are typed by hand ("DM-mod/DCD", "TRAKHEEES,DCD", "Takhees/dcd",
 * "DDA DCD", "31-Aug-26", "JUN-28-2026", "23/12/2025 - REVISION"), so the
 * readers recognise what they can and leave the rest for a person to see.
 */

/** Authorities the CRM tracks, with the spellings found in the sheets. */
const AUTHORITY_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ["DMC", /\bDMC\b/i],
  ["DM", /\bDM\b/i],
  ["DCD", /\bDCD\b/i],
  ["DDA", /\bDDA\b/i],
  ["DEWA", /\bDEWA\b/i],
  // TRAKHEES, Trakhees, TRAKHEEES, Takhees
  ["TRAKHEES", /\bTR?A?KHE+S\b/i],
  // NAKHEEL, NAKHEEEL, NAKEEL
  ["NAKHEEL", /\bNAKH?E+L\b/i],
  ["CONCORDIA", /\bCONCORDIA\b/i],
  ["EMAAR", /\bEMAAR\b/i],
  ["JAFZA", /\bJAFZA\b/i],
  ["RTA", /\bRTA\b/i],
  ["DSO", /\bDSO\b/i],
  ["TECOM", /\bTECOM\b/i],
  ["DUBAI SOUTH", /\bDUBAI\s+SOUTH\b/i],
  ["BUILDING MANAGEMENT", /\b(BUILDING|BLDG|MALL)\s+MANAG/i],
];

export const KNOWN_AUTHORITIES = AUTHORITY_PATTERNS.map(([code]) => code);

/** The authorities named in a cell, in the order written, without duplicates. */
export function readAuthorities(cell: string | null | undefined): string[] {
  if (!cell) return [];
  return AUTHORITY_PATTERNS.flatMap(([code, pattern]) => {
    const match = pattern.exec(cell);
    return match ? [{ code, position: match.index }] : [];
  })
    .sort((a, b) => a.position - b.position)
    .map(({ code }) => code);
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/** Month number from "JAN", "June", "SEPT"; undefined when not a month. */
export function readMonth(word: string): number | undefined {
  return MONTHS[word.trim().slice(0, 3).toLowerCase()];
}

const toFullYear = (year: number) => (year < 100 ? 2000 + year : year);

/** "YYYY-MM-DD" for a real calendar date, otherwise undefined. */
export function isoDate(
  year: number,
  month: number,
  day: number,
): string | undefined {
  const fullYear = toFullYear(year);
  const date = new Date(Date.UTC(fullYear, month - 1, day));
  const isReal =
    date.getUTCFullYear() === fullYear &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  if (!isReal) return undefined;
  return `${String(fullYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Date patterns seen in the sheets, tried in order on the whole cell. */
const DATE_READERS: ReadonlyArray<(text: string) => string | undefined> = [
  // 2026-06-17
  (text) => {
    const m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text);
    return m ? isoDate(+m[1], +m[2], +m[3]) : undefined;
  },
  // 15 Nov 2025
  (text) => {
    const m = /\b(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})\b/.exec(text);
    const month = m && readMonth(m[2]);
    return m && month ? isoDate(+m[3], month, +m[1]) : undefined;
  },
  // JUN-28-2026, Nov-07-2026
  (text) => {
    const m = /\b([A-Za-z]{3,9})-(\d{1,2})-(\d{4})\b/.exec(text);
    const month = m && readMonth(m[1]);
    return m && month ? isoDate(+m[3], month, +m[2]) : undefined;
  },
  // 31-Aug-26, 9-Feb-27, 24-Nov-2026
  (text) => {
    const m = /\b(\d{1,2})-([A-Za-z]{3,9})-(\d{2}|\d{4})\b/.exec(text);
    const month = m && readMonth(m[2]);
    return m && month ? isoDate(+m[3], month, +m[1]) : undefined;
  },
  // 23/12/2025: day first, as written in the UAE; month first only when the
  // first number cannot be a month.
  (text) => {
    const m = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/.exec(text);
    if (!m) return undefined;
    const [first, second, year] = [+m[1], +m[2], +m[3]];
    return second > 12
      ? isoDate(year, first, second)
      : isoDate(year, second, first);
  },
];

/** The first date written in a cell, or undefined when it holds none. */
export function readDate(cell: string | null | undefined): string | undefined {
  if (!cell) return undefined;
  for (const read of DATE_READERS) {
    const date = read(cell);
    if (date) return date;
  }
  return undefined;
}

/** A cell that only holds filler such as "....." or "-". */
export function isFiller(cell: string | null | undefined): boolean {
  return !cell || /^[\s.\-…–_]*$/.test(cell);
}

/** Trimmed text with inner line breaks and runs of spaces collapsed. */
export function cleanText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return String(cell).replace(/\s+/g, " ").trim();
}
