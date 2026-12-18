import { Building2, Calendar, CheckCircle2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProjectDocumentNOC } from "../types";
import { ModalShell } from "../misc/ModalShell";
import { FormField, SaveError } from "../misc/validation/FormField";
import { controlClass } from "../misc/validation/formErrors";
import { todayInput } from "../misc/validation/fields";
import { useValidatedForm } from "../misc/validation/useValidatedForm";
import { documentSchema } from "./projectItemSchemas";

export type NewProjectDocument = Omit<ProjectDocumentNOC, "id">;

interface AddDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Saves the document; a rejection keeps the form open with the reason. */
  onSubmit: (doc: NewProjectDocument) => Promise<void> | void;
}

const FORM_ID = "project-document";

const AUTHORITIES = [
  "Dubai Municipality (DM)",
  "Dubai Civil Defence (DCD)",
  "Dubai Electricity & Water Authority (DEWA)",
  "Dubai Development Authority (DDA)",
  "Trakhees (PCFC)",
  "Emaar Properties PJSC",
  "Nakheel Community Management",
  "Concordia (DMCC/JLT)",
  "Dubai South (DWC)",
  "Other Regulatory Authority",
];

const CATEGORY_LABELS: Record<ProjectDocumentNOC["category"], string> = {
  permit: "Authority permit",
  drawing: "Approved drawing",
  noc: "Developer / landlord NOC",
  rams: "Method statement and RAMS",
  contract: "Contract / insurance",
  handover: "Completion certificate",
};

const STATUS_LABELS: Record<ProjectDocumentNOC["status"], string> = {
  pending_submission: "Pending submission",
  under_review: "Under authority review",
  revision_required: "Revision required",
  approved: "Approved",
  expired: "Expired",
};

export const AddDocumentModal = (props: AddDocumentModalProps) =>
  props.isOpen ? <DocumentForm {...props} /> : null;

const DocumentForm = ({ onClose, onSubmit }: AddDocumentModalProps) => {
  const form = useValidatedForm(FORM_ID, documentSchema, {
    authority: AUTHORITIES[0],
    category: "permit",
    title: "",
    referenceNo: "",
    status: "under_review",
    submissionDate: todayInput(),
    expiryDate: "",
    fileUrl: "",
    notes: "",
  });
  const { errors, bind } = form;

  const save = form.handleSubmit(async (data) => {
    await onSubmit({
      authority: data.authority,
      category: data.category,
      title: data.title,
      reference_no: data.referenceNo,
      status: data.status,
      submission_date: data.submissionDate || undefined,
      approval_date: data.status === "approved" ? todayInput() : undefined,
      expiry_date: data.expiryDate || undefined,
      file_url: data.fileUrl || undefined,
      notes: data.notes || undefined,
    });
    onClose();
  });

  return (
    <ModalShell
      id={FORM_ID}
      title="Add permit / NOC document"
      description="Register an authority submission, NOC reference or compliance certificate."
      onClose={onClose}
    >
      <form noValidate onSubmit={save} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField
            form={form}
            name="authority"
            required
            label={
              <>
                <Building2 className="h-3.5 w-3.5" /> Authority
              </>
            }
          >
            <select
              {...bind("authority")}
              className={controlClass(errors, "authority")}
            >
              {AUTHORITIES.map((authority) => (
                <option key={authority} value={authority}>
                  {authority}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            form={form}
            name="category"
            required
            label={
              <>
                <FileText className="h-3.5 w-3.5" /> Category
              </>
            }
          >
            <select
              {...bind("category")}
              className={controlClass(errors, "category")}
            >
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </FormField>
        </div>

        <FormField form={form} name="title" required label="Document title">
          <input
            type="text"
            maxLength={200}
            placeholder="e.g. Building permit for fit-out works"
            {...bind("title")}
            className={controlClass(errors, "title")}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField
            form={form}
            name="referenceNo"
            required
            label="Reference number"
          >
            <input
              type="text"
              maxLength={80}
              placeholder="e.g. DM-BP-2026-04512"
              {...bind("referenceNo")}
              className={controlClass(errors, "referenceNo", "font-mono")}
            />
          </FormField>
          <FormField
            form={form}
            name="status"
            required
            label={
              <>
                <CheckCircle2 className="h-3.5 w-3.5" /> Status
              </>
            }
          >
            <select
              {...bind("status")}
              className={controlClass(errors, "status")}
            >
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField
            form={form}
            name="submissionDate"
            label={
              <>
                <Calendar className="h-3.5 w-3.5" /> Submitted on
              </>
            }
          >
            <input
              type="date"
              {...bind("submissionDate")}
              className={controlClass(errors, "submissionDate")}
            />
          </FormField>
          <FormField
            form={form}
            name="expiryDate"
            label={
              <>
                <Calendar className="h-3.5 w-3.5" /> Expires on
              </>
            }
          >
            <input
              type="date"
              min={String(form.values.submissionDate || "")}
              {...bind("expiryDate")}
              className={controlClass(errors, "expiryDate")}
            />
          </FormField>
        </div>

        <FormField
          form={form}
          name="fileUrl"
          label="Link to the file"
          hint="Paste the Google Drive or SharePoint link (optional)."
        >
          <input
            type="url"
            inputMode="url"
            placeholder="https://"
            {...bind("fileUrl")}
            className={controlClass(errors, "fileUrl")}
          />
        </FormField>

        <FormField form={form} name="notes" label="Notes">
          <textarea
            rows={2}
            maxLength={2000}
            {...bind("notes")}
            className={controlClass(errors, "notes")}
          />
        </FormField>

        <SaveError message={form.saveError} />

        <div className="flex items-center justify-end gap-2.5 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={form.saving}>
            {form.saving ? "Saving…" : "Add document"}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
};
