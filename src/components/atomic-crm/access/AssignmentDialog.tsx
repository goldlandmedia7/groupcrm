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
import { errorMessage } from "../misc/validation/formErrors";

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
    setBusy(true);
    setError("");
    try {
      const payload = userAccessAssignmentSchema.parse({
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
