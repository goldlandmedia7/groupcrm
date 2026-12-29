import { useId, useState } from "react";
import * as Papa from "papaparse";
import { useDataProvider, useNotify, type DataProvider } from "ra-core";
import { FileUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import type { Project } from "../../types";
import { parseProjectSheet, type ParsedSheet } from "./parseProjectSheet";
import { planProjectImport, type ImportPlan } from "./planProjectImport";
import { runProjectImport, type ProjectImportResult } from "./runProjectImport";
import {
  ProjectImportPreview,
  ProjectImportReport,
} from "./ProjectImportPreview";

const EXISTING_PAGE_SIZE = 500;

type Step =
  | { name: "pick" }
  | { name: "reading" }
  | { name: "preview"; sheet: ParsedSheet; plan: ImportPlan }
  | { name: "saving"; done: number; total: number }
  | { name: "done"; result: ProjectImportResult };

const readCsv = (file: File): Promise<string[][]> =>
  new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      header: false,
      skipEmptyLines: false,
      complete: (results) => resolve(results.data),
      error: (error) => reject(error),
    });
  });

/** Every project the person can see, so a re-import updates, never duplicates. */
async function fetchAllProjects(
  dataProvider: DataProvider,
): Promise<Project[]> {
  const projects: Project[] = [];
  for (let page = 1; ; page += 1) {
    const { data, total } = await dataProvider.getList<Project>("projects", {
      pagination: { page, perPage: EXISTING_PAGE_SIZE },
      sort: { field: "id", order: "ASC" },
      filter: {},
    });
    projects.push(...data);
    const isLastPage =
      data.length < EXISTING_PAGE_SIZE ||
      (typeof total === "number" && projects.length >= total);
    if (isLastPage) return projects;
  }
}

interface ProjectImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: () => void;
  defaultTenantId: number;
}

export const ProjectImportDialog = ({
  isOpen,
  onClose,
  onImported,
  defaultTenantId,
}: ProjectImportDialogProps) => {
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const fieldId = useId();
  const [tenantId, setTenantId] = useState(defaultTenantId);
  const [step, setStep] = useState<Step>({ name: "pick" });
  const [readError, setReadError] = useState<string | null>(null);
  const isSaving = step.name === "saving";

  const close = () => {
    if (isSaving) return;
    setStep({ name: "pick" });
    setReadError(null);
    onClose();
  };
  const { requestClose } = useModalShortcuts({
    isOpen,
    onClose: close,
    closeOnEscape: !isSaving,
  });

  if (!isOpen) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setReadError(null);
    setStep({ name: "reading" });
    try {
      const [rows, existing] = await Promise.all([
        readCsv(file),
        fetchAllProjects(dataProvider),
      ]);
      const sheet = parseProjectSheet(rows);
      const plan = planProjectImport(sheet.projects, existing, tenantId);
      setStep({ name: "preview", sheet, plan });
    } catch (error) {
      setReadError(
        error instanceof Error
          ? `The file could not be read: ${error.message}`
          : "The file could not be read.",
      );
      setStep({ name: "pick" });
    }
  };

  const handleImport = async (plan: ImportPlan) => {
    const total = plan.actions.length;
    setStep({ name: "saving", done: 0, total });
    const result = await runProjectImport(dataProvider, plan, (done) =>
      setStep({ name: "saving", done, total }),
    );
    setStep({ name: "done", result });
    if (result.created + result.updated > 0) {
      broadcastCrmMutation("projects");
      onImported?.();
    }
    notify(
      result.failures.length === 0
        ? `Projects imported: ${result.created} new, ${result.updated} updated`
        : `Projects imported with ${result.failures.length} failed rows`,
      { type: result.failures.length === 0 ? "success" : "warning" },
    );
  };

  const changeCount =
    step.name === "preview" ? step.plan.creates + step.plan.updates : 0;
  const missingColumns =
    step.name === "preview" ? step.sheet.missingColumns : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${fieldId}-title`}
        className="w-full max-w-2xl max-h-[calc(100dvh-env(safe-area-inset-top))] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-t-xl sm:rounded-xl border border-border bg-card text-card-foreground shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-primary" />
            <h2 id={`${fieldId}-title`} className="text-base font-bold">
              Import projects
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSaving}
            className="-mr-2 inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer disabled:opacity-40"
            aria-label="Close import"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {(step.name === "pick" || step.name === "reading") && (
            <>
              <p className="text-xs text-muted-foreground">
                Choose the projects sheet saved as CSV. Columns used: NO,
                PROJECT NAME, LOCATION, AUTHORITIES, PERMIT EXPIRY DATE,
                COMPLETION, GENERAL NOTE and DRAWINGS SIDE PENDINGS. Projects
                already in the CRM are matched on their number and updated, so
                the same sheet can be imported again.
              </p>
              <div>
                <label
                  htmlFor={`${fieldId}-company`}
                  className="block text-xs font-medium mb-1"
                >
                  Operating Company
                </label>
                <select
                  id={`${fieldId}-company`}
                  value={tenantId}
                  onChange={(e) => setTenantId(Number(e.target.value))}
                  className="w-full h-11 sm:h-9 rounded-md border border-input bg-background px-2.5 text-base sm:text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value={1}>GL · Goldland Contracting LLC</option>
                  <option value={2}>AT · Abbadi Tech Technical Services</option>
                  <option value={3}>CV · Casavera Interiors LLC</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${fieldId}-file`}
                  className="block text-xs font-medium mb-1"
                >
                  Sheet (CSV)
                </label>
                <input
                  id={`${fieldId}-file`}
                  type="file"
                  accept=".csv,text/csv"
                  disabled={step.name === "reading"}
                  onChange={(e) => handleFile(e.target.files?.[0])}
                  className="block w-full text-xs file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-primary-foreground"
                />
              </div>
              {step.name === "reading" && (
                <p className="text-xs text-muted-foreground" role="status">
                  Reading the sheet and comparing it with existing projects…
                </p>
              )}
              {readError && (
                <p className="text-xs text-destructive" role="alert">
                  {readError}
                </p>
              )}
            </>
          )}

          {step.name === "preview" && (
            <>
              {missingColumns.length > 0 ? (
                <p className="text-xs text-destructive" role="alert">
                  The sheet has no {missingColumns.join(" or ")} column, so
                  nothing can be imported. Check the header row.
                </p>
              ) : (
                <ProjectImportPreview sheet={step.sheet} plan={step.plan} />
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setStep({ name: "pick" })}
                >
                  Choose another file
                </Button>
                <Button
                  size="sm"
                  disabled={changeCount === 0 || missingColumns.length > 0}
                  onClick={() => handleImport(step.plan)}
                >
                  {changeCount === 0
                    ? "Nothing to import"
                    : `Import ${changeCount} projects`}
                </Button>
              </div>
            </>
          )}

          {step.name === "saving" && (
            <p className="text-sm" role="status">
              Saving {step.done} of {step.total} projects… Keep this window
              open.
            </p>
          )}

          {step.name === "done" && (
            <>
              <ProjectImportReport result={step.result} />
              <div className="flex justify-end pt-2 border-t border-border">
                <Button size="sm" onClick={close}>
                  Close
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
