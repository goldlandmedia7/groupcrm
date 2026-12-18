import { useEffect, useState, type FormEvent } from "react";
import { Label } from "@/components/ui/label";
import { userAccessAssignmentSchema } from "./accessSchemas";
import {
  invokeAccess,
  type AccessRole,
  type AccessTenant,
  type UserRow,
} from "./accessApi";
import { Modal, ModalActions } from "./AccessModal";
import {
  MAX_TEMPORARY_DAYS,
  temporaryAccessSchema,
  toGulfDate,
} from "./lifecycleSchemas";
import { errorMessage } from "./errorMessage";
import { FieldMessage } from "./OffboardDialog";

export function AssignmentDialog({
  user,
  roles,
  tenants: companyOptions,
  onLoadRoles,
  onClose,
  onSaved,
}: {
  user: UserRow;
  roles: AccessRole[];
  tenants: AccessTenant[];
  onLoadRoles: () => Promise<AccessRole[]>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [allRoles, setAllRoles] = useState(roles);
  const [roleId, setRoleId] = useState(
    String(
      user.memberships.find((item) => item.is_default)?.access_role_id ||
        user.memberships[0]?.access_role_id ||
        "",
    ),
  );
  const [companyIds, setCompanyIds] = useState(
    user.memberships
      .slice()
      .sort((a, b) => Number(b.is_default) - Number(a.is_default))
      .map((item) => item.tenant_id),
  );
  const currentEnd = user.memberships.find(
    (item) => (item.status ?? "active") === "active" && item.effective_to,
  )?.effective_to;
  const [isTemporary, setIsTemporary] = useState(Boolean(currentEnd));
  const [endDate, setEndDate] = useState(
    currentEnd ? toGulfDate(currentEnd) : "",
  );
  const [endDateError, setEndDateError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!allRoles.length)
      void onLoadRoles()
        .then((result) => {
          setAllRoles(result);
          if (!roleId && result[0]) setRoleId(String(result[0].id));
        })
        .catch((cause) => setError(String(cause)));
  }, [allRoles.length, onLoadRoles, roleId]);
  const allowedRoles = allRoles.filter(
    (role) =>
      !role.tenant_id ||
      (companyIds.length === 1 && companyIds.includes(role.tenant_id)),
  );
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const window = temporaryAccessSchema().safeParse({
      isTemporary,
      endDate,
    });
    if (!window.success) {
      setEndDateError(window.error.issues[0].message);
      return;
    }
    setEndDateError("");
    setBusy(true);
    setError("");
    try {
      const payload = userAccessAssignmentSchema.parse({
        effective_to: window.data,
        user_id: user.user_id,
        access_role_id: Number(roleId),
        tenant_ids: companyIds,
        default_tenant_id: companyIds[0],
      });
      await invokeAccess("assign_user", payload);
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Could not update user access."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Manage ${user.first_name} ${user.last_name}`}
      close={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        <div>
          <Label>Operating companies</Label>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {companyOptions.map((tenant) => (
              <label
                key={tenant.id}
                className="flex items-center gap-2 rounded-md border p-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={companyIds.includes(tenant.id)}
                  onChange={(event) =>
                    setCompanyIds(
                      event.target.checked
                        ? [...companyIds, tenant.id]
                        : companyIds.filter((id) => id !== tenant.id),
                    )
                  }
                />
                {tenant.name}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            First selected company is the default workspace.
          </p>
        </div>
        <div>
          <Label>Role</Label>
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={roleId}
            required
            onChange={(event) => setRoleId(event.target.value)}
          >
            {allowedRoles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="space-y-2 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">Duration</legend>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isTemporary}
              onChange={(event) => setIsTemporary(event.target.checked)}
            />
            Temporary access (ends automatically)
          </label>
          {isTemporary && (
            <div>
              <Label htmlFor="assignment-end-date">Access ends on *</Label>
              <input
                id="assignment-end-date"
                type="date"
                className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={endDate}
                aria-invalid={endDateError ? true : undefined}
                aria-describedby={
                  endDateError
                    ? "assignment-end-date-error"
                    : "assignment-end-date-hint"
                }
                onChange={(event) => setEndDate(event.target.value)}
              />
              <p
                id="assignment-end-date-hint"
                className="mt-1 text-xs text-muted-foreground"
              >
                Up to {MAX_TEMPORARY_DAYS} days. They and their manager are
                reminded 7 days before it ends.
              </p>
              <FieldMessage
                id="assignment-end-date-error"
                message={endDateError}
              />
            </div>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions onClose={onClose} busy={busy} submitLabel="Save access" />
      </form>
    </Modal>
  );
}
