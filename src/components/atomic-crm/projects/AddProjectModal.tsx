import { useId, useState } from "react";
import { useCreate, useGetIdentity, useNotify } from "ra-core";
import { X, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import { PROJECT_STAGES } from "./projectStages";
import { createProjectPayload } from "./projectPayload";
import { projectFormSchema, type ProjectFormValues } from "./projectFormSchema";
import type { Project } from "../types";

interface AddProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: () => void;
  defaultTenantId?: number;
}

export const AddProjectModal = ({
  isOpen,
  onClose,
  onCreated,
  defaultTenantId = 1,
}: AddProjectModalProps) => {
  const [create, { isPending }] = useCreate<Project>();
  const { data: identity } = useGetIdentity();
  const notify = useNotify();

  const fieldId = useId();
  const ids = {
    title: `${fieldId}-title`,
    name: `${fieldId}-name`,
    reference: `${fieldId}-reference`,
    referenceHint: `${fieldId}-reference-hint`,
    company: `${fieldId}-company`,
    stage: `${fieldId}-stage`,
    value: `${fieldId}-value`,
    date: `${fieldId}-date`,
    location: `${fieldId}-location`,
    scope: `${fieldId}-scope`,
  };
  const [name, setName] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [tenantId, setTenantId] = useState<number>(defaultTenantId);
  const [stageId, setStageId] = useState<string>("new_project");
  const [contractValue, setContractValue] = useState<string>("");
  const [siteLocation, setSiteLocation] = useState("");
  const [targetDate, setTargetDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 45);
    return d.toISOString().split("T")[0];
  });
  const [scopeSummary, setScopeSummary] = useState("");
  const [validationErrors, setValidationErrors] = useState<
    Partial<Record<keyof ProjectFormValues, string>>
  >({});

  const { requestClose, discardPrompt } = useModalShortcuts({
    isOpen,
    onClose,
    guardUnsavedChanges: true,
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = projectFormSchema.safeParse({
      name,
      referenceNo,
      tenantId,
      stageId,
      contractValue,
      targetDate,
      siteLocation,
      scopeSummary,
    });
    if (!parsed.success) {
      setValidationErrors(
        parsed.error.issues.reduce<
          Partial<Record<keyof ProjectFormValues, string>>
        >((errors, issue) => {
          const field = issue.path[0];
          if (
            field === "name" ||
            field === "referenceNo" ||
            field === "tenantId" ||
            field === "stageId" ||
            field === "contractValue" ||
            field === "targetDate" ||
            field === "siteLocation" ||
            field === "scopeSummary"
          ) {
            if (!errors[field]) errors[field] = issue.message;
          }
          return errors;
        }, {}),
      );
      return;
    }
    setValidationErrors({});

    try {
      const payload = createProjectPayload({
        name: parsed.data.name,
        referenceNo: parsed.data.referenceNo,
        tenantId: parsed.data.tenantId,
        stageId: parsed.data.stageId,
        contractValue: parsed.data.contractValue,
        targetDate: parsed.data.targetDate,
        siteLocation: parsed.data.siteLocation,
        scopeSummary: parsed.data.scopeSummary,
        engineerId:
          typeof identity?.id === "number" && identity.id > 0
            ? identity.id
            : undefined,
      });
      const created = await create(
        "projects",
        { data: payload },
        { returnPromise: true },
      );
      notify(
        created?.reference_no
          ? `Project ${created.reference_no} created`
          : "Project created",
        { type: "success" },
      );
      broadcastCrmMutation("projects");
      setName("");
      setReferenceNo("");
      setContractValue("");
      setSiteLocation("");
      setScopeSummary("");
      onCreated?.();
      onClose();
    } catch (error) {
      notify(
        error instanceof Error
          ? `Failed to create project: ${error.message}`
          : "Failed to create project",
        { type: "error" },
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      {discardPrompt}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={ids.title}
        className="w-full max-w-lg max-h-[calc(100dvh-env(safe-area-inset-top))] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-t-xl sm:rounded-xl border border-border bg-card text-card-foreground shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            <h2 id={ids.title} className="text-base font-bold">
              New Project
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="-mr-2 inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {Object.keys(validationErrors).length > 0 && (
            <p className="text-xs text-destructive" role="alert">
              Review the highlighted fields before creating the project.
            </p>
          )}
          <div>
            <label
              htmlFor={ids.name}
              className="block text-xs font-medium text-foreground mb-1"
            >
              Project Name *
            </label>
            <input
              id={ids.name}
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setValidationErrors((errors) => ({
                  ...errors,
                  name: undefined,
                }));
              }}
              placeholder="e.g. Business Bay Office Fit-Out & DEWA Approval"
              className="w-full h-11 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              aria-invalid={Boolean(validationErrors.name)}
            />
            {validationErrors.name && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                {validationErrors.name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={ids.reference}
              className="block text-xs font-medium text-foreground mb-1"
            >
              Reference Number
            </label>
            <input
              id={ids.reference}
              type="text"
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              value={referenceNo}
              onChange={(e) => {
                setReferenceNo(e.target.value);
                setValidationErrors((errors) => ({
                  ...errors,
                  referenceNo: undefined,
                }));
              }}
              placeholder="Assigned automatically"
              className="w-full h-11 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm tabular-nums focus:outline-none focus:ring-1 focus:ring-ring"
              aria-invalid={Boolean(validationErrors.referenceNo)}
              aria-describedby={ids.referenceHint}
            />
            {validationErrors.referenceNo ? (
              <p
                id={ids.referenceHint}
                className="mt-1 text-xs text-destructive"
                role="alert"
              >
                {validationErrors.referenceNo}
              </p>
            ) : (
              <p
                id={ids.referenceHint}
                className="mt-1 text-xs text-muted-foreground"
              >
                Leave blank to number it automatically, or enter your own, for
                example GLP-04-JAN-2026.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={ids.company}
                className="block text-xs font-medium text-foreground mb-1"
              >
                Operating Company
              </label>
              <select
                id={ids.company}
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
                htmlFor={ids.stage}
                className="block text-xs font-medium text-foreground mb-1"
              >
                Initial Project Stage
              </label>
              <select
                id={ids.stage}
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                className="w-full h-11 sm:h-9 rounded-md border border-input bg-background px-2.5 text-base sm:text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {PROJECT_STAGES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.order}. {st.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={ids.value}
                className="block text-xs font-medium text-foreground mb-1"
              >
                Contract Value (AED)
              </label>
              <input
                id={ids.value}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="e.g. 1,500,000"
                value={contractValue}
                onChange={(e) => {
                  setContractValue(e.target.value);
                  setValidationErrors((errors) => ({
                    ...errors,
                    contractValue: undefined,
                  }));
                }}
                className="w-full h-11 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                aria-invalid={Boolean(validationErrors.contractValue)}
              />
              {validationErrors.contractValue && (
                <p className="mt-1 text-xs text-destructive" role="alert">
                  {validationErrors.contractValue}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={ids.date}
                className="block text-xs font-medium text-foreground mb-1"
              >
                Target Completion Date
              </label>
              <input
                id={ids.date}
                type="date"
                value={targetDate}
                onChange={(e) => {
                  setTargetDate(e.target.value);
                  setValidationErrors((errors) => ({
                    ...errors,
                    targetDate: undefined,
                  }));
                }}
                className="w-full h-11 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                aria-invalid={Boolean(validationErrors.targetDate)}
              />
              {validationErrors.targetDate && (
                <p className="mt-1 text-xs text-destructive" role="alert">
                  {validationErrors.targetDate}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor={ids.location}
              className="block text-xs font-medium text-foreground mb-1"
            >
              Site Location
            </label>
            <input
              id={ids.location}
              type="text"
              value={siteLocation}
              onChange={(e) => {
                setSiteLocation(e.target.value);
                setValidationErrors((errors) => ({
                  ...errors,
                  siteLocation: undefined,
                }));
              }}
              placeholder="e.g. Business Bay, Dubai"
              className="w-full h-11 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {validationErrors.siteLocation && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                {validationErrors.siteLocation}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={ids.scope}
              className="block text-xs font-medium text-foreground mb-1"
            >
              Scope Summary
            </label>
            <textarea
              id={ids.scope}
              rows={2}
              value={scopeSummary}
              onChange={(e) => {
                setScopeSummary(e.target.value);
                setValidationErrors((errors) => ({
                  ...errors,
                  scopeSummary: undefined,
                }));
              }}
              placeholder="Authority approvals, MEP execution, or fit-out deliverables..."
              className="w-full rounded-md border border-input bg-background p-2.5 text-base sm:text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {validationErrors.scopeSummary && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                {validationErrors.scopeSummary}
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 border-t border-border pb-[env(safe-area-inset-bottom)] sm:flex-row sm:justify-end sm:pb-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11 sm:h-8"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-11 sm:h-8"
              disabled={isPending}
            >
              {isPending ? "Creating..." : "Create Project"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
