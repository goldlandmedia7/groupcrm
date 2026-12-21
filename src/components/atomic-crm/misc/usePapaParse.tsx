import * as Papa from "papaparse";
import { useCallback, useMemo, useRef, useState } from "react";

/** A CSV line that was not imported, and why. */
export type ImportFailure = {
  /** Line number in the file, counting the header as line 1 */
  line: number;
  message: string;
};

/** What a batch reports: rows created, and why the others were refused. */
export type BatchResult = {
  created: number;
  failures: Array<{ index: number; message: string }>;
};

// Enough to show every distinct reason without holding a huge file's errors.
const MAX_KEPT_FAILURES = 1000;

// Papa Parse's row 0 is line 2 of the file: line 1 holds the headers.
const FIRST_DATA_LINE = 2;

export type ImportState =
  | {
      state: "idle";
    }
  | {
      state: "parsing";
    }
  | {
      state: "running" | "complete";

      rowCount: number;
      importCount: number;
      errorCount: number;

      // Why rows were refused, by CSV line (capped at MAX_KEPT_FAILURES)
      failures: ImportFailure[];

      // The remaining time in milliseconds
      remainingTime: number | null;
    }
  | {
      state: "error";

      error: Error;
    };

type usePapaParseProps<T> = {
  // The import batch size
  batchSize?: number;

  // Columns to keep as text, because a leading zero is meaningful there
  textColumns?: string[];

  // processBatch reports how many rows were imported, and why others were not
  processBatch(batch: T[]): Promise<BatchResult>;
};

export function usePapaParse<T>({
  batchSize = 10,
  textColumns,
  processBatch,
}: usePapaParseProps<T>) {
  const importIdRef = useRef<number>(0);

  const [importer, setImporter] = useState<ImportState>({
    state: "idle",
  });

  const reset = useCallback(() => {
    setImporter({
      state: "idle",
    });
    importIdRef.current += 1;
  }, []);

  const parseCsv = useCallback(
    (file: File) => {
      setImporter({
        state: "parsing",
      });

      const importId = importIdRef.current;
      Papa.parse<T>(file, {
        header: true,
        skipEmptyLines: true,
        async complete(results) {
          if (importIdRef.current !== importId) {
            return;
          }

          setImporter({
            state: "running",
            rowCount: results.data.length,
            errorCount: results.errors.length,
            failures: results.errors
              .slice(0, MAX_KEPT_FAILURES)
              .map((parseError) => ({
                line: (parseError.row ?? 0) + FIRST_DATA_LINE,
                message: parseError.message,
              })),
            importCount: 0,
            remainingTime: null,
          });

          let totalTime = 0;
          for (let i = 0; i < results.data.length; i += batchSize) {
            if (importIdRef.current !== importId) {
              return;
            }

            const batch = results.data.slice(i, i + batchSize);
            try {
              const start = Date.now();
              // A batch reports how many of its rows the backend accepted, so
              // the rows it refused count as errors while the records that did
              // land are not reported as failures.
              const { created, failures } = await processBatch(batch);
              totalTime += Date.now() - start;

              const meanTime = totalTime / (i + batch.length);
              setImporter((previous) => {
                if (previous.state === "running") {
                  const importCount = previous.importCount + created;
                  const errorCount =
                    previous.errorCount + (batch.length - created);
                  return {
                    ...previous,
                    importCount,
                    errorCount,
                    failures: [
                      ...previous.failures,
                      ...failures.map(({ index, message }) => ({
                        line: i + index + FIRST_DATA_LINE,
                        message,
                      })),
                    ].slice(0, MAX_KEPT_FAILURES),
                    remainingTime:
                      meanTime *
                      (results.data.length - importCount - errorCount),
                  };
                }
                return previous;
              });
            } catch (error) {
              console.error("Failed to import batch", error);
              const message =
                error instanceof Error && error.message
                  ? error.message
                  : "This group of rows could not be imported.";
              setImporter((previous) =>
                previous.state === "running"
                  ? {
                      ...previous,
                      errorCount: previous.errorCount + batch.length,
                      failures: [
                        ...previous.failures,
                        ...batch.map((_row, index) => ({
                          line: i + index + FIRST_DATA_LINE,
                          message,
                        })),
                      ].slice(0, MAX_KEPT_FAILURES),
                    }
                  : previous,
              );
            }
          }

          setImporter((previous) =>
            previous.state === "running"
              ? {
                  ...previous,
                  state: "complete",
                  remainingTime: null,
                }
              : previous,
          );
        },
        error(error) {
          console.error(error);
          setImporter({
            state: "error",
            error,
          });
        },
        // Numeric-looking cells are converted, except where a leading zero
        // carries meaning: a "02134" zipcode would be stored as 2134.
        dynamicTyping: (field) => !textColumns?.includes(String(field)),
      });
    },
    [batchSize, processBatch, textColumns],
  );

  return useMemo(
    () => ({
      importer,
      parseCsv,
      reset,
    }),
    [importer, parseCsv, reset],
  );
}
