import { User, Phone, Mail, Building, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActiveTenant } from "@/hooks/useTenant";
import type { ProjectTeamMember } from "../types";
import { ModalShell } from "../misc/ModalShell";
import { FormField, SaveError } from "../misc/validation/FormField";
import { controlClass } from "../misc/validation/formErrors";
import { useValidatedForm } from "../misc/validation/useValidatedForm";
import { teamMemberSchema } from "./projectItemSchemas";

export type NewTeamMember = Omit<ProjectTeamMember, "id">;

interface AddTeamMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Saves the member; a rejection keeps the form open with the reason. */
  onSubmit: (member: NewTeamMember) => Promise<void> | void;
}

const FORM_ID = "project-team-member";

export const AddTeamMemberModal = (props: AddTeamMemberModalProps) =>
  props.isOpen ? <TeamMemberForm {...props} /> : null;

const TeamMemberForm = ({ onClose, onSubmit }: AddTeamMemberModalProps) => {
  const { tenant } = useActiveTenant();
  const form = useValidatedForm(FORM_ID, teamMemberSchema, {
    name: "",
    role: "",
    company: tenant?.tenant_id ? tenant.legal_name : "",
    phone: "",
    email: "",
    isPrimary: false,
  });
  const { errors, bind } = form;

  const save = form.handleSubmit(async (data) => {
    await onSubmit({
      name: data.name,
      role: data.role,
      company: data.company,
      phone: data.phone || undefined,
      email: data.email || undefined,
      is_primary_contact: data.isPrimary,
    });
    onClose();
  });

  return (
    <ModalShell
      id={FORM_ID}
      title="Add project team member"
      description="Engineers, consultants, client representatives or subcontractors."
      onClose={onClose}
    >
      <form noValidate onSubmit={save} className="space-y-4 text-xs">
        <FormField
          form={form}
          name="name"
          required
          label={
            <>
              <User className="h-3.5 w-3.5" /> Full name
            </>
          }
        >
          <input
            type="text"
            maxLength={120}
            {...bind("name")}
            className={controlClass(errors, "name")}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField
            form={form}
            name="role"
            required
            label={
              <>
                <Briefcase className="h-3.5 w-3.5" /> Role
              </>
            }
          >
            <input
              type="text"
              maxLength={120}
              list={`${FORM_ID}-roles`}
              placeholder="e.g. Site Engineer"
              {...bind("role")}
              className={controlClass(errors, "role")}
            />
            <datalist id={`${FORM_ID}-roles`}>
              {[
                "Project Director",
                "Project Manager",
                "Site Engineer",
                "Permitting Specialist",
                "Interior Architect",
                "Client Representative",
                "Consultant",
                "Subcontractor",
              ].map((role) => (
                <option key={role} value={role} />
              ))}
            </datalist>
          </FormField>
          <FormField
            form={form}
            name="company"
            label={
              <>
                <Building className="h-3.5 w-3.5" /> Company
              </>
            }
          >
            <input
              type="text"
              maxLength={160}
              {...bind("company")}
              className={controlClass(errors, "company")}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField
            form={form}
            name="phone"
            label={
              <>
                <Phone className="h-3.5 w-3.5" /> Phone
              </>
            }
          >
            <input
              type="tel"
              inputMode="tel"
              placeholder="+971 50 123 4567"
              {...bind("phone")}
              className={controlClass(errors, "phone", "font-mono")}
            />
          </FormField>
          <FormField
            form={form}
            name="email"
            label={
              <>
                <Mail className="h-3.5 w-3.5" /> Email
              </>
            }
          >
            <input
              type="email"
              {...bind("email")}
              className={controlClass(errors, "email")}
            />
          </FormField>
        </div>

        <label className="flex items-center gap-2 font-medium text-foreground">
          <input
            type="checkbox"
            checked={Boolean(form.values.isPrimary)}
            onChange={(e) => form.setField("isPrimary", e.target.checked)}
            className="h-4 w-4 rounded border-border"
          />
          Primary contact for this project
        </label>

        <SaveError message={form.saveError} />

        <div className="flex items-center justify-end gap-2.5 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={form.saving}>
            {form.saving ? "Saving…" : "Add member"}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
};
