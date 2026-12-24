import { useGetList, useNotify, useUpdate } from "ra-core";
import { Button } from "@/components/ui/button";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import type { Project, Sale } from "../types";
import { ModalShell } from "../misc/ModalShell";
import { FormField, SaveError } from "../misc/validation/FormField";
import { controlClass } from "../misc/validation/formErrors";
import { useValidatedForm } from "../misc/validation/useValidatedForm";
import {
  contractValueField,
  PROJECT_STATUSES,
  projectEditSchema,
} from "./projectFormSchema";
import { projectEditPatch } from "./projectPayload";

const FORM_ID = "project-edit";

/** "1500000" -> "AED 1,500,000" under the field, so a missing zero is visible. */
const budgetHint = (raw: string): string | undefined => {
  const parsed = contractValueField.safeParse(raw);
  if (!parsed.success || raw.trim() === "") return undefined;
  return `AED ${parsed.data.toLocaleString("en-AE", { maximumFractionDigits: 2 })}`;
};

interface EditProjectModalProps {
  project: Project;
  onClose: () => void;
  onSaved: () => void;
}

/** Edit a project's details. The company never changes. */
export function EditProjectModal({
  project,
  onClose,
  onSaved,
}: EditProjectModalProps) {
  const notify = useNotify();
  const [update] = useUpdate<Project>();
  const { data: staff = [] } = useGetList<Sale>("sales", {
    pagination: { page: 1, perPage: 500 },
    sort: { field: "first_name", order: "ASC" },
    filter: { "disabled@neq": true },
  });
  const form = useValidatedForm(FORM_ID, projectEditSchema, {
    name: project.name ?? "",
    referenceNo: project.reference_no ?? "",
    // 0 is what an imported project without a budget holds: start empty.
    contractValue: project.contract_value ? String(project.contract_value) : "",
    startDate: project.start_date ?? "",
    targetDate: project.target_completion_date ?? "",
    status: project.status,
    leadId: project.engineer_id == null ? "" : String(project.engineer_id),
    siteLocation: project.site_location ?? "",
    scopeSummary: project.scope_summary ?? "",
  });
  const { errors, bind } = form;

  const save = form.handleSubmit(async (data) => {
    const patch = projectEditPatch(project, data);
    if (Object.keys(patch).length > 0) {
      await update(
        "projects",
        { id: project.id, data: patch, previousData: project },
        { mutationMode: "pessimistic", returnPromise: true },
      );
      broadcastCrmMutation("projects");
      notify("Project updated", { type: "success" });
    }
    onSaved();
    onClose();
  });

  // The current lead stays selectable even if they have since been disabled.
  const leadKnown = staff.some(
    (person) => String(person.id) === String(project.engineer_id),
  );

  return (
    <ModalShell
      id={FORM_ID}
      title="Edit project"
      description={`${project.reference_no ?? ""} · the company cannot change`}
      onClose={onClose}
    >
      <form noValidate onSubmit={save} className="space-y-4 text-xs">
        <FormField form={form} name="name" required label="Project name">
          <input
            type="text"
            maxLength={160}
            {...bind("name")}
            className={controlClass(errors, "name")}
          />
        </FormField>

        <FormField
          form={form}
          name="referenceNo"
          label="Reference number"
          hint="Correct it if it was typed wrongly, for example GLP-04-JAN-2026. Leave blank to keep the current number."
        >
          <input
            type="text"
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            {...bind("referenceNo")}
            className={controlClass(errors, "referenceNo", "tabular-nums")}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField
            form={form}
            name="contractValue"
            label="Contract value / budget (AED)"
            hint={budgetHint(String(form.values.contractValue ?? ""))}
          >
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="e.g. 1,500,000"
              {...bind("contractValue")}
              className={controlClass(errors, "contractValue")}
            />
          </FormField>
          <FormField form={form} name="status" required label="Status">
            <select
              {...bind("status")}
              className={controlClass(errors, "status")}
            >
              {PROJECT_STATUSES.map((status) => (
                <option key={status.id} value={status.id}>
                  {status.label}
                </option>
              ))}
            </select>
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField form={form} name="startDate" label="Start date">
            <input
              type="date"
              {...bind("startDate")}
              className={controlClass(errors, "startDate")}
            />
          </FormField>
          <FormField form={form} name="targetDate" label="Target handover">
            <input
              type="date"
              {...bind("targetDate")}
              className={controlClass(errors, "targetDate")}
            />
          </FormField>
        </div>

        <FormField form={form} name="leadId" label="Project lead">
          <select
            {...bind("leadId")}
            className={controlClass(errors, "leadId")}
          >
            <option value="">Not assigned</option>
            {!leadKnown && project.engineer_id != null && (
              <option value={String(project.engineer_id)}>
                Current lead (no longer active)
              </option>
            )}
            {staff.map((person) => (
              <option key={person.id} value={String(person.id)}>
                {person.first_name} {person.last_name}
              </option>
            ))}
          </select>
        </FormField>

        <FormField form={form} name="siteLocation" label="Site location">
          <input
            type="text"
            maxLength={250}
            {...bind("siteLocation")}
            className={controlClass(errors, "siteLocation")}
          />
        </FormField>

        <FormField form={form} name="scopeSummary" label="Scope summary">
          <textarea
            rows={3}
            maxLength={2000}
            {...bind("scopeSummary")}
            className={controlClass(errors, "scopeSummary")}
          />
        </FormField>

        <SaveError message={form.saveError} />

        <div className="flex items-center justify-end gap-2.5 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={form.saving}>
            {form.saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}
