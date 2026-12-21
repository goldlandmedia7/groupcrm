import type { DataProvider } from "ra-core";
import type { Project } from "../../types";
import type { ImportAction, ImportPlan } from "./planProjectImport";

/** Rows saved at the same time; small enough not to trip rate limits. */
export const IMPORT_BATCH_SIZE = 5;

export type ProjectImportFailure = {
  line: number;
  reference: string;
  message: string;
};

export type ProjectImportResult = {
  created: number;
  updated: number;
  unchanged: number;
  failures: ProjectImportFailure[];
};

type DatabaseError = { message?: string; code?: string; details?: string };

const readError = (error: unknown): DatabaseError => {
  if (error instanceof Error) {
    const body = (error as Error & { body?: DatabaseError }).body;
    return { ...body, message: body?.message ?? error.message };
  }
  if (typeof error === "object" && error !== null) {
    return error as DatabaseError;
  }
  return { message: String(error) };
};

/** Turns a database refusal into a sentence a project manager can act on. */
export function describeSaveError(error: unknown): string {
  const { message = "", code } = readError(error);
  if (
    code === "42501" ||
    /row-level security|permission denied/i.test(message)
  ) {
    return "You do not have permission to add or edit projects in this company.";
  }
  if (code === "23505" || /duplicate key/i.test(message)) {
    return "Another project already uses this reference number.";
  }
  if (code === "23514" || /check constraint/i.test(message)) {
    return `A value is outside what the CRM accepts (${message}).`;
  }
  if (code === "22P02" || code === "22007" || code === "22008") {
    return `A value has the wrong format (${message}).`;
  }
  return message || "The project could not be saved.";
}

async function runAction(
  dataProvider: DataProvider,
  action: ImportAction,
): Promise<"created" | "updated" | "unchanged"> {
  if (action.kind === "create") {
    await dataProvider.create<Project>("projects", {
      data: action.data as Project,
    });
    return "created";
  }
  if (action.kind === "update") {
    await dataProvider.update<Project>("projects", {
      id: action.existing.id,
      data: action.changes as Partial<Project>,
      previousData: action.existing,
    });
    return "updated";
  }
  return "unchanged";
}

/**
 * Saves the plan in small parallel batches. One refused row never stops the
 * rest: every failure is kept with its line so it can be fixed and re-imported.
 */
export async function runProjectImport(
  dataProvider: DataProvider,
  plan: ImportPlan,
  onProgress?: (done: number, total: number) => void,
): Promise<ProjectImportResult> {
  const result: ProjectImportResult = {
    created: 0,
    updated: 0,
    unchanged: 0,
    failures: [],
  };
  const { actions } = plan;
  for (let start = 0; start < actions.length; start += IMPORT_BATCH_SIZE) {
    const batch = actions.slice(start, start + IMPORT_BATCH_SIZE);
    const outcomes = await Promise.allSettled(
      batch.map((action) => runAction(dataProvider, action)),
    );
    outcomes.forEach((outcome, index) => {
      if (outcome.status === "fulfilled") {
        result[outcome.value] += 1;
        return;
      }
      const { row } = batch[index];
      result.failures.push({
        line: row.line,
        reference: row.reference_no,
        message: describeSaveError(outcome.reason),
      });
    });
    onProgress?.(
      Math.min(start + batch.length, actions.length),
      actions.length,
    );
  }
  return result;
}
