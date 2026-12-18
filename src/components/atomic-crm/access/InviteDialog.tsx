import { useEffect, useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inviteUserAccessSchema } from "./accessSchemas";
import { invokeAccess, type AccessRole, type AccessTenant } from "./accessApi";
import { Modal, ModalActions } from "./AccessModal";
import { errorMessage } from "../misc/validation/formErrors";

export function InviteDialog({
  roles,
  tenants: companyOptions,
  defaultTenantId,
  onClose,
  onSaved,
}: {
  roles: AccessRole[];
  tenants: AccessTenant[];
  defaultTenantId: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedCompanies, setSelectedCompanies] = useState<number[]>([
    defaultTenantId,
  ]);
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    employee_code: "",
    designation: "",
    department: "",
    access_role_id: "",
  });
  const availableRoles = roles.filter(
    (role) =>
      !role.tenant_id ||
      (selectedCompanies.length === 1 &&
        selectedCompanies.includes(role.tenant_id)),
  );
  useEffect(() => {
    if (!form.access_role_id && availableRoles[0])
      setForm((value) => ({
        ...value,
        access_role_id: String(availableRoles[0].id),
      }));
  }, [availableRoles, form.access_role_id]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = inviteUserAccessSchema.parse({
        ...form,
        access_role_id: Number(form.access_role_id),
        tenant_ids: selectedCompanies,
      });
      const result = await invokeAccess<{ email_sent: boolean }>(
        "invite_user",
        { ...payload, default_tenant_id: selectedCompanies[0] },
      );
      onSaved(
        result.email_sent
          ? "Invitation sent. The user can set a password from the email."
          : "Account created. Password setup email failed; resend it after checking the email configuration.",
      );
    } catch (cause) {
      setError(errorMessage(cause, "Could not invite user."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Invite a user" close={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              "first_name",
              "last_name",
              "email",
              "phone",
              "employee_code",
              "designation",
              "department",
            ] as const
          ).map((field) => (
            <div
              key={field}
              className={field === "email" ? "sm:col-span-2" : ""}
            >
              <Label htmlFor={`invite-${field}`} className="capitalize">
                {field.replaceAll("_", " ")}
                {["first_name", "last_name", "email"].includes(field)
                  ? " *"
                  : ""}
              </Label>
              <Input
                id={`invite-${field}`}
                required={["first_name", "last_name", "email"].includes(field)}
                type={field === "email" ? "email" : "text"}
                value={form[field]}
                onChange={(event) =>
                  setForm({ ...form, [field]: event.target.value })
                }
              />
            </div>
          ))}
        </div>
        <div>
          <Label>Operating companies *</Label>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {companyOptions.map((tenant) => (
              <label
                key={tenant.id}
                className="flex items-center gap-2 rounded-md border p-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={selectedCompanies.includes(tenant.id)}
                  onChange={(event) =>
                    setSelectedCompanies(
                      event.target.checked
                        ? [...selectedCompanies, tenant.id]
                        : selectedCompanies.filter((id) => id !== tenant.id),
                    )
                  }
                />
                {tenant.name}
              </label>
            ))}
          </div>
        </div>
        <div>
          <Label htmlFor="invite-role">Role *</Label>
          <select
            id="invite-role"
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={form.access_role_id}
            required
            onChange={(event) =>
              setForm({ ...form, access_role_id: event.target.value })
            }
          >
            {availableRoles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions
          onClose={onClose}
          busy={busy}
          submitLabel="Send invitation"
        />
      </form>
    </Modal>
  );
}
