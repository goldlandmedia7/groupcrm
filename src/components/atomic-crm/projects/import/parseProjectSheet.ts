import type { Project } from "../../types";
import { PROJECT_STAGES } from "../projectStages";
import { deriveProgress } from "./deriveProgress";
import {
  cleanText,
  isFiller,
  readAuthorities,
  readDate,
  readMonth,
} from "./sheetValues";

/** One project read from the sheet, ready to compare with the CRM. */
export type ParsedProject = {
  /** Line in the file, counting from 1 */
  line: number;
  reference_no: string;
  name: string;
  site_location: string;
  authorities: string[];
  completed_authorities: string[];
  permit_expiry_date: string | null;
  start_date: string | null;
  status: Project["status"];
  current_stage: string;
  progress_percent: number;
  scope_summary: string;
  /** Things a person should check; the row is still imported */
  warnings: string[];
};

export type SheetRowIssue = {
  line: number;
  reference?: string;
  name?: string;
  reason: string;
};

export type ParsedSheet = {
  projects: ParsedProject[];
  /** Rows deliberately left out (placeholders) */
  skipped: SheetRowIssue[];
  /** Rows that cannot be imported until fixed */
  errors: SheetRowIssue[];
  /** Required columns the file does not have; nothing can be imported */
  missingColumns: string[];
};

type Column =
  | "reference"
  | "name"
  | "location"
  | "authorities"
  | "permit"
  | "completion"
  | "note"
  | "drawings";

/** Header spellings accepted for each column, lower case. */
const HEADER_ALIASES: Record<Column, string[]> = {
  reference: ["no", "no.", "ref", "reference", "reference_no", "project no"],
  name: ["project name", "name", "project"],
  location: ["location", "site location", "site_location"],
  authorities: ["authorities", "authority"],
  permit: ["permit expiry date", "permit expiry", "permit_expiry_date"],
  completion: ["completion", "completed authorities", "completed_authorities"],
  note: ["general note", "note", "notes"],
  drawings: ["drawings side pendings", "drawings pending"],
};

const REQUIRED_COLUMNS: Column[] = ["reference", "name"];

const PLACEHOLDER_NAME = /number is missing/i;
// "GLP-01-JAN-2025", "GLP-114 B-OCT-2026", "GLP-27-MAY -2025"
const REFERENCE_DATE =
  /^[A-Z]+\s*-\s*\d+\s*[A-Z]?\s*-\s*([A-Za-z]+)\s*-\s*(\d+)/i;
// The numbered sheets start in 2025; a year before 2020 is a typing slip
// ("GLP-90-AUG-2016" in a 2026 list), so it is flagged rather than trusted.
const FIRST_YEAR = 2020;

type HeaderMap = Partial<Record<Column, number>>;

const normalizeHeader = (cell: string) =>
  cleanText(cell)
    .toLowerCase()
    .replace(/\s*\*$/, "");

function readHeader(row: string[]): HeaderMap {
  const map: HeaderMap = {};
  row.forEach((cell, index) => {
    const header = normalizeHeader(cell);
    for (const [column, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(header) && map[column as Column] === undefined) {
        map[column as Column] = index;
      }
    }
  });
  return map;
}

const isHeaderRow = (row: string[]) => {
  const map = readHeader(row);
  return REQUIRED_COLUMNS.every((column) => map[column] !== undefined);
};

/**
 * Reads a project sheet exported as CSV (rows of cells). Title rows above the
 * header, repeated headers and blank section rows are ignored.
 */
export function parseProjectSheet(
  rows: string[][],
  now: Date = new Date(),
): ParsedSheet {
  const headerIndex = rows.findIndex(isHeaderRow);
  if (headerIndex === -1) {
    return {
      projects: [],
      skipped: [],
      errors: [],
      missingColumns: ["NO (reference)", "PROJECT NAME"],
    };
  }

  const header = readHeader(rows[headerIndex]);
  const result: ParsedSheet = {
    projects: [],
    skipped: [],
    errors: [],
    missingColumns: [],
  };
  const seen = new Map<string, number>();

  rows.slice(headerIndex + 1).forEach((row, offset) => {
    const line = headerIndex + offset + 2;
    if (isHeaderRow(row)) return;

    const cell = (column: Column) =>
      header[column] === undefined ? "" : cleanText(row[header[column]!]);
    const reference = cell("reference");
    const name = cell("name");

    // Section titles ("PROJECTS -2026") and blank lines carry no project.
    if (!name && !looksLikeReference(reference)) return;

    if (!reference) {
      result.errors.push({
        line,
        name,
        reason: "The NO (reference) is empty.",
      });
      return;
    }
    if (!name) {
      result.errors.push({
        line,
        reference,
        reason: "The PROJECT NAME is empty.",
      });
      return;
    }
    if (isPlaceholder(name, row, header)) {
      result.skipped.push({
        line,
        reference,
        name,
        reason: "Placeholder row with no project details.",
      });
      return;
    }

    const duplicateOf = seen.get(reference.toUpperCase());
    if (duplicateOf !== undefined) {
      result.errors.push({
        line,
        reference,
        name,
        reason: `The reference ${reference} is already used on line ${duplicateOf}.`,
      });
      return;
    }
    seen.set(reference.toUpperCase(), line);

    result.projects.push(
      toProject({
        line,
        reference,
        name,
        location: cell("location"),
        authoritiesText: cell("authorities"),
        permitText: cell("permit"),
        completionText: cell("completion"),
        note: cell("note"),
        drawings: cell("drawings"),
        now,
      }),
    );
  });

  return result;
}

// "GLP-01-...", never a section title such as "PROJECTS -2026".
const looksLikeReference = (text: string) => /^[A-Z]{2,6}-\s*\d/i.test(text);

/** "(CLIENT TBC)" with nothing else, or "NUMBER IS MISSING". */
function isPlaceholder(name: string, row: string[], header: HeaderMap) {
  if (PLACEHOLDER_NAME.test(name)) return true;
  const otherCells = (Object.keys(header) as Column[])
    .filter((column) => column !== "reference" && column !== "name")
    .map((column) => cleanText(row[header[column]!]));
  return /^\(.*\)$/.test(name) && otherCells.every((value) => !value);
}

function toProject(input: {
  line: number;
  reference: string;
  name: string;
  location: string;
  authoritiesText: string;
  permitText: string;
  completionText: string;
  note: string;
  drawings: string;
  now: Date;
}): ParsedProject {
  const warnings: string[] = [];
  const { status, stageId } = deriveProgress(input.note);
  // COMPLETION lists the authorities a completion certificate is needed from
  // (and "DONE" once all are in); they are part of the project's authorities.
  const authorities = [
    ...new Set([
      ...readAuthorities(input.authoritiesText),
      ...readAuthorities(input.completionText),
    ]),
  ];
  const completed = readCompleted(input.completionText, authorities, status);
  const permitDate = readDate(input.permitText) ?? null;
  const startDate = readStartDate(input.reference, input.now);
  if (!startDate) {
    warnings.push(
      `Could not read a month and year from the reference "${input.reference}".`,
    );
  }
  if (input.permitText && !isFiller(input.permitText) && !permitDate) {
    warnings.push(`Permit expiry "${input.permitText}" is not a date.`);
  }
  if (input.authoritiesText && authorities.length === 0) {
    warnings.push(`No known authority in "${input.authoritiesText}".`);
  }

  const stage =
    PROJECT_STAGES.find((candidate) => candidate.id === stageId) ??
    PROJECT_STAGES[0];

  return {
    line: input.line,
    reference_no: input.reference,
    name: input.name,
    site_location: isFiller(input.location) ? "" : input.location,
    authorities,
    completed_authorities: completed,
    permit_expiry_date: permitDate,
    start_date: startDate,
    status,
    current_stage: stage.label,
    progress_percent: stage.progressPercent,
    scope_summary: buildSummary(input, authorities, permitDate),
    warnings,
  };
}

/**
 * Authorities known to have issued completion. The sheet only says so with
 * "DONE" or for a completed project; for an ongoing one the COMPLETION cell
 * names who completion is still needed from, so nothing is marked done (the
 * cell's text is kept in the summary).
 */
function readCompleted(
  text: string,
  authorities: string[],
  status: Project["status"],
): string[] {
  if (/^no need/i.test(text)) return [];
  if (/^done$/i.test(text)) return authorities;
  if (status !== "completed") return [];
  const named = readAuthorities(text);
  return named.length > 0 ? named : authorities;
}

function readStartDate(reference: string, now: Date): string | null {
  const match = REFERENCE_DATE.exec(reference);
  if (!match) return null;
  const month = readMonth(match[1]);
  const year = Number(match[2]);
  const latestYear = now.getUTCFullYear() + 1;
  if (!month || year < FIRST_YEAR || year > latestYear) return null;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/**
 * The sheet's note, plus the original cell text wherever the structured
 * fields could not hold all of it, so nothing typed in the sheet is lost.
 */
function buildSummary(
  input: {
    authoritiesText: string;
    permitText: string;
    completionText: string;
    note: string;
    drawings: string;
  },
  authorities: string[],
  permitDate: string | null,
): string {
  const lines = [isFiller(input.note) ? "" : input.note];
  if (
    input.authoritiesText &&
    !isFiller(input.authoritiesText) &&
    input.authoritiesText.toUpperCase() !== authorities.join(", ")
  ) {
    lines.push(`Authorities (sheet): ${input.authoritiesText}`);
  }
  if (input.completionText && !isFiller(input.completionText)) {
    lines.push(`Completion (sheet): ${input.completionText}`);
  }
  if (input.permitText && !isFiller(input.permitText)) {
    const isPlainDate =
      permitDate && /^[\w\s/.-]{6,12}$/.test(input.permitText);
    if (!isPlainDate) lines.push(`Permit (sheet): ${input.permitText}`);
  }
  if (input.drawings && !isFiller(input.drawings)) {
    lines.push(`Drawings pending: ${input.drawings}`);
  }
  return lines.filter(Boolean).join("\n");
}
