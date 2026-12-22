import type { ParsedSheet, SheetRowIssue } from "./parseProjectSheet";
import type { ImportPlan } from "./planProjectImport";
import type { ProjectImportResult } from "./runProjectImport";

/** Rows listed per section; the rest are counted, not printed. */
const MAX_LISTED_ROWS = 50;

const STATUS_LABELS: Record<string, string> = {
  in_progress: "In progress",
  completed: "Completed",
  on_hold: "On hold",
  delayed: "Delayed",
  cancelled: "Cancelled",
};

const Count = ({ label, value }: { label: string; value: number }) => (
  <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
    <div className="text-lg font-bold tabular-nums">{value}</div>
    <div className="text-[11px] text-muted-foreground">{label}</div>
  </div>
);

const RowList = ({
  title,
  rows,
  tone,
}: {
  title: string;
  rows: { key: string; text: string }[];
  tone: "error" | "warning" | "muted";
}) => {
  if (rows.length === 0) return null;
  const toneClass =
    tone === "error"
      ? "text-destructive"
      : tone === "warning"
        ? "text-amber-600 dark:text-amber-400"
        : "text-muted-foreground";
  return (
    <section className="space-y-1">
      <h3 className={`text-xs font-semibold ${toneClass}`}>
        {title} ({rows.length})
      </h3>
      <ul className="max-h-40 overflow-y-auto rounded-md border border-border text-[11px] divide-y divide-border">
        {rows.slice(0, MAX_LISTED_ROWS).map((row) => (
          <li key={row.key} className="px-2.5 py-1.5">
            {row.text}
          </li>
        ))}
      </ul>
      {rows.length > MAX_LISTED_ROWS && (
        <p className="text-[11px] text-muted-foreground">
          and {rows.length - MAX_LISTED_ROWS} more
        </p>
      )}
    </section>
  );
};

const issueRows = (issues: SheetRowIssue[]) =>
  issues.map((issue) => ({
    key: `${issue.line}-${issue.reason}`,
    text: `Line ${issue.line}${issue.reference ? ` · ${issue.reference}` : ""}${
      issue.name ? ` · ${issue.name}` : ""
    }: ${issue.reason}`,
  }));

export const ProjectImportPreview = ({
  sheet,
  plan,
}: {
  sheet: ParsedSheet;
  plan: ImportPlan;
}) => {
  const statusCounts = sheet.projects.reduce<Record<string, number>>(
    (counts, project) => ({
      ...counts,
      [project.status]: (counts[project.status] ?? 0) + 1,
    }),
    {},
  );
  const warningRows = sheet.projects.flatMap((project) =>
    project.warnings.map((warning) => ({
      key: `${project.line}-${warning}`,
      text: `Line ${project.line} · ${project.reference_no}: ${warning}`,
    })),
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Count label="New projects" value={plan.creates} />
        <Count label="Will be updated" value={plan.updates} />
        <Count label="Already up to date" value={plan.unchanged} />
        <Count
          label="Not imported"
          value={sheet.errors.length + sheet.skipped.length}
        />
      </div>

      {sheet.projects.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Status from the sheet:{" "}
          {Object.entries(statusCounts)
            .map(
              ([status, count]) =>
                `${STATUS_LABELS[status] ?? status} ${count}`,
            )
            .join(" · ")}
        </p>
      )}

      <RowList
        title="Rows that must be fixed in the sheet"
        rows={issueRows(sheet.errors)}
        tone="error"
      />
      <RowList
        title="Placeholder rows left out"
        rows={issueRows(sheet.skipped)}
        tone="muted"
      />
      <RowList
        title="Imported, but worth checking"
        rows={warningRows}
        tone="warning"
      />
    </div>
  );
};

export const ProjectImportReport = ({
  result,
}: {
  result: ProjectImportResult;
}) => (
  <div className="space-y-4">
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <Count label="Created" value={result.created} />
      <Count label="Updated" value={result.updated} />
      <Count label="Unchanged" value={result.unchanged} />
      <Count label="Failed" value={result.failures.length} />
    </div>
    {result.failures.length === 0 ? (
      <p
        className="text-xs text-emerald-600 dark:text-emerald-400"
        role="status"
      >
        Every project was saved.
      </p>
    ) : (
      <RowList
        title="Rows the CRM refused"
        rows={result.failures.map((failure) => ({
          key: `${failure.line}-${failure.reference}`,
          text: `Line ${failure.line} · ${failure.reference}: ${failure.message}`,
        }))}
        tone="error"
      />
    )}
  </div>
);
