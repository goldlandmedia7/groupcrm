import { useState } from "react";
import { useCreate, useGetIdentity, useNotify } from "ra-core";
import { X, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import { PROJECT_STAGES, findProjectStage } from "./projectStages";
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

  const [name, setName] = useState("");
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

  useModalShortcuts({ isOpen, onClose });

  if (!isOpen) return null;

  const prefix = tenantId === 1 ? "GL" : tenantId === 2 ? "AT" : "CV";
  const stageDef = findProjectStage(stageId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = projectFormSchema.safeParse({
      name,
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

    const refNo = `${prefix}-PRJ-${new Date().getFullYear()}-${String(
      Math.floor(100 + Math.random() * 900),
    )}`;

    const milestones = PROJECT_STAGES.map((st, idx) => ({
      id: `m-${idx + 1}`,
      title: st.label,
      completed: st.order < stageDef.order || stageDef.id === "completed",
      due_date: targetDate,
    }));

    try {
      await create(
        "projects",
        {
          data: {
            reference_no: refNo,
            name: name.trim(),
            tenant_id: tenantId,
            engineer_id: identity?.id ?? 0,
            status: stageDef.id === "completed" ? "completed" : "in_progress",
            current_stage: stageDef.label,
            progress_percent: stageDef.progressPercent,
            contract_value: parsed.data.contractValue,
            start_date: new Date().toISOString().split("T")[0],
            target_completion_date: parsed.data.targetDate,
            site_location: parsed.data.siteLocation || "Dubai, UAE",
            scope_summary:
              parsed.data.scopeSummary ||
              "Project delivery and authority approvals.",
            milestones,
            daily_logs: [],
            noc_documents: [],
            team_members: [],
            created_at: new Date().toISOString(),
          },
        },
        {
          onSuccess: () => {
            notify(`Project ${refNo} created`, { type: "success" });
            broadcastCrmMutation("projects");
            setName("");
            setContractValue("");
            setSiteLocation("");
            setScopeSummary("");
            onCreated?.();
            onClose();
          },
        },
      );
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-border bg-card text-card-foreground shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            <h2 className="text-base font-bold">New Project</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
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
            <label className="block text-xs font-medium text-foreground mb-1">
              Project Name *
            </label>
            <input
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
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              aria-invalid={Boolean(validationErrors.name)}
            />
            {validationErrors.name && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                {validationErrors.name}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">
                Operating Company
              </label>
              <select
                value={tenantId}
                onChange={(e) => setTenantId(Number(e.target.value))}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value={1}>GL · Goldland Contracting LLC</option>
                <option value={2}>AT · Abbadi Tech Technical Services</option>
                <option value={3}>CV · Casavera Interiors LLC</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1">
                Initial Project Stage
              </label>
              <select
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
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
              <label className="block text-xs font-medium text-foreground mb-1">
                Contract Value (AED)
              </label>
              <input
                type="number"
                min="0"
                value={contractValue}
                onChange={(e) => {
                  setContractValue(e.target.value);
                  setValidationErrors((errors) => ({
                    ...errors,
                    contractValue: undefined,
                  }));
                }}
                placeholder="150000"
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                aria-invalid={Boolean(validationErrors.contractValue)}
              />
              {validationErrors.contractValue && (
                <p className="mt-1 text-xs text-destructive" role="alert">
                  {validationErrors.contractValue}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1">
                Target Completion Date
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => {
                  setTargetDate(e.target.value);
                  setValidationErrors((errors) => ({
                    ...errors,
                    targetDate: undefined,
                  }));
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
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
            <label className="block text-xs font-medium text-foreground mb-1">
              Site Location
            </label>
            <input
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
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {validationErrors.siteLocation && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                {validationErrors.siteLocation}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Scope Summary
            </label>
            <textarea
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
              className="w-full rounded-md border border-input bg-background p-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {validationErrors.scopeSummary && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                {validationErrors.scopeSummary}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isPending}>
              {isPending ? "Creating..." : "Create Project"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
