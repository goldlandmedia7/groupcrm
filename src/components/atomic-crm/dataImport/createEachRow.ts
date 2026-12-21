import { describeImportError } from "./describeImportError";
import type { ImportBatchResult } from "./types";

/**
 * Creates one record per row and reports how many actually landed, and why
 * the others were refused.
 *
 * `Promise.all` would reject on the first row the database refuses while the
 * other creates have already fired, so `usePapaParse` counted a whole batch as
 * failed even though most of its records existed — users then fixed the file
 * and re-imported, duplicating everything that had gone through. Settling every
 * create instead keeps the report in line with what was written.
 */
export const createEachRow = async (
  creates: Promise<unknown>[],
): Promise<ImportBatchResult> => {
  const results = await Promise.allSettled(creates);
  const failures = results.flatMap((result, index) =>
    result.status === "rejected"
      ? [{ index, message: describeImportError(result.reason) }]
      : [],
  );
  return { created: results.length - failures.length, failures };
};
