import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inviteUserAccessSchema } from "./accessSchemas";
import { invokeAccess, type AccessRole, type AccessTenant } from "./accessApi";
import { Modal, ModalActions } from "./AccessModal";
import { RoleSelect } from "./RoleSelect";
import { grantsAdminPowers } from "./roleSummary";
import { errorMessage } from "../misc/validation/formErrors";
import { generatePassword } from "./generatePassword";

type SignInMethod = "password" | "email";

export function InviteDialog({
  roles,
  tenants: companyOptions,
  defaultTenantId,
  isSuperAdmin,
  onClose,
  onSaved,
}: {
  isSuperAdmin: boolean;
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
  const [method, setMethod] = useState<SignInMethod>("password");
  const [password, setPassword] = useState("");
  const [alsoEmail, setAlsoEmail] = useState(false);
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
    // Start from the first ordinary job role, never an admin role.
    const firstJobRole = availableRoles.find(
      (role) => !grantsAdminPowers(role.permissions),
    );
    if (!form.access_role_id && firstJobRole)
      setForm((value) => ({
        ...value,
        access_role_id: String(firstJobRole.id),
      }));
  }, [availableRoles, form.access_role_id]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const usePassword = method === "password";
      const payload = inviteUserAccessSchema.parse({
        ...form,
        access_role_id: Number(form.access_role_id),
        tenant_ids: selectedCompanies,
        password: usePassword ? password : undefined,
        send_setup_email: usePassword ? alsoEmail : true,
      });
      const result = await invokeAccess<{ email_sent: boolean }>(
        "invite_user",
        { ...payload, default_tenant_id: selectedCompanies[0] },
      );
      onSaved(createdMessage(usePassword, payload.send_setup_email, result));
    } catch (cause) {
      setError(errorMessage(cause, "Could not invite user."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Add a user" close={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Step number={1} title="Who is this person?">
          <div className="grid gap-3 sm:grid-cols-2">
            {REQUIRED_FIELDS.map(({ field, label, hint }) => (
              <div
                key={field}
                className={field === "email" ? "sm:col-span-2" : ""}
              >
                <Label htmlFor={`invite-${field}`}>{label} *</Label>
                <Input
                  id={`invite-${field}`}
                  required
                  type={field === "email" ? "email" : "text"}
                  autoComplete="off"
                  value={form[field]}
                  onChange={(event) =>
                    setForm({ ...form, [field]: event.target.value })
                  }
                />
                {hint && (
                  <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
                )}
              </div>
            ))}
          </div>
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              More details (optional)
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {OPTIONAL_FIELDS.map(({ field, label }) => (
                <div key={field}>
                  <Label htmlFor={`invite-${field}`}>{label}</Label>
                  <Input
                    id={`invite-${field}`}
                    type={field === "phone" ? "tel" : "text"}
                    value={form[field]}
                    onChange={(event) =>
                      setForm({ ...form, [field]: event.target.value })
                    }
                  />
                </div>
              ))}
            </div>
          </details>
        </Step>

        <Step
          number={2}
          title="Which companies will they work in?"
          hint="Tick every company this person works for."
        >
          <div className="grid gap-2 sm:grid-cols-3">
            {companyOptions.map((tenant) => (
              <label
                key={tenant.id}
                className="flex min-h-11 items-center gap-2 rounded-md border p-2 text-sm"
              >
                <input
                  type="checkbox"
                  className="size-4"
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
        </Step>

        <Step
          number={3}
          title="What is their job in the CRM?"
          hint="The role decides what they can see and do. You can change it later."
        >
          <RoleSelect
            id="invite-role"
            roles={availableRoles}
            value={form.access_role_id}
            isSuperAdmin={isSuperAdmin}
            onChange={(roleId) => setForm({ ...form, access_role_id: roleId })}
          />
        </Step>

        <Step number={4} title="How will they sign in?">
          <fieldset className="space-y-2">
            <legend className="sr-only">How will they sign in?</legend>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name="invite-method"
                className="size-4"
                checked={method === "password"}
                onChange={() => setMethod("password")}
              />
              Set a password now
            </label>
            {method === "password" && (
              <div className="space-y-2 pl-6">
                <Label htmlFor="invite-password">Password *</Label>
                <div className="flex gap-2">
                  <Input
                    id="invite-password"
                    type="text"
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPassword(generatePassword())}
                  >
                    Create one for me
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  At least 10 characters with a letter and a number. Give it to
                  them in person or by phone; they choose their own the first
                  time they sign in.
                </p>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={alsoEmail}
                    onChange={(event) => setAlsoEmail(event.target.checked)}
                  />
                  Also email them a link to set their own password
                </label>
              </div>
            )}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name="invite-method"
                className="size-4"
                checked={method === "email"}
                onChange={() => setMethod("email")}
              />
              Email them a setup link
            </label>
          </fieldset>
        </Step>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions
          onClose={onClose}
          busy={busy}
          submitLabel={
            method === "password" ? "Create user" : "Send invitation"
          }
        />
      </form>
    </Modal>
  );
}

const REQUIRED_FIELDS = [
  { field: "first_name", label: "First name", hint: "" },
  { field: "last_name", label: "Last name", hint: "" },
  {
    field: "email",
    label: "Work email",
    hint: "They sign in with this email address.",
  },
] as const;

const OPTIONAL_FIELDS = [
  { field: "phone", label: "Mobile number" },
  { field: "employee_code", label: "Employee ID" },
  { field: "designation", label: "Job title" },
  { field: "department", label: "Department" },
] as const;

/** A numbered step of the form, so the order is obvious at a glance. */
function Step({
  number,
  title,
  hint,
  children,
}: {
  number: number;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3" aria-label={title}>
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
            {number}
          </span>
          {title}
        </h3>
        {hint && (
          <p className="mt-1 pl-8 text-xs text-muted-foreground">{hint}</p>
        )}
      </div>
      {children}
    </section>
  );
}

function createdMessage(
  usedPassword: boolean,
  wantedEmail: boolean,
  result: { email_sent: boolean },
): string {
  if (wantedEmail && !result.email_sent) {
    return usedPassword
      ? "User created and can sign in with the password you set. The setup email could not be sent."
      : "Account created. Password setup email failed; resend it after checking the email configuration.";
  }
  if (usedPassword) {
    return result.email_sent
      ? "User created. They can sign in with the password you set, or use the link in their email."
      : "User created. Share the password privately; they will choose their own at first sign-in.";
  }
  return "Invitation sent. The user can set a password from the email.";
}
