import type { ImportableResourceName } from "./useImportableResources";

/**
 * A single parsed CSV cell. Papa Parse runs with `dynamicTyping`, so numeric and
 * boolean cells are already converted, an empty cell is null, and everything
 * else is a string.
 */
export type ImportCell = string | number | boolean | null;

/** One parsed CSV row, keyed by column header. */
export type ImportRow = Record<string, ImportCell>;

/** A row of a batch that was not imported, and why. */
export type ImportRowFailure = {
  /** Position of the row inside its batch, from 0 */
  index: number;
  /** Plain-language reason, shown to the person importing */
  message: string;
};

/** What happened to one batch: how many rows landed, and why the rest did not. */
export type ImportBatchResult = {
  created: number;
  failures: ImportRowFailure[];
};

/**
 * Creates the records of one batch of parsed CSV rows, and returns how many of
 * them were created and why the database refused the others.
 */
export type ProcessImportBatch = (
  batch: ImportRow[],
  /** Operating company the records are added to. */
  tenantId?: number,
) => Promise<ImportBatchResult>;

/** A resource the import dialog can import a CSV file into. */
export type ImportableResource = {
  /** Resource name, as registered in the Admin (e.g. "companies") */
  name: ImportableResourceName;
  /** CSV content offered as a downloadable template for this resource */
  sampleCsv: string;
  /**
   * Columns Papa Parse must leave as text, because a leading zero carries
   * meaning there: a `02134` zipcode would otherwise be stored as `2134`.
   */
  textColumns?: string[];
  processBatch: ProcessImportBatch;
};
