import { useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { accessRoleSchema } from "./accessSchemas";
import { invokeAccess, type AccessRole, type AccessTenant } from "./accessApi";
import { Modal, ModalActions } from "./AccessModal";
import { ModulePermissionRow } from "./ModulePermissionRow";
import { applyGrantUpdates, groupByModule } from "./roleGrants";
import { errorMessage } from "../misc/validation/formErrors";

export function RoleDialog({
  role,
  permissions,
  tenants: companyOptions,
  onClose,
  onSaved,
}: {
  role: AccessRole;
  permissions: Array<{
    permission_key: string;
    module: string;
    action: string;
    description: string;
  }>;
  tenants: AccessTenant[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const granted = new Map(
    draft.permissions.map((permission) => [
      permission.permission_key,
      permission,
    ]),
  );
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const roleKey =
        draft.role_key ||
        draft.label
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "");
      const payload = accessRoleSchema.parse({
        role_id: draft.id || undefined,
        role_key: roleKey,
        label: draft.label,
        description: draft.description,
        tenant_id: draft.tenant_id,
        permissions: draft.permissions,
      });
      await invokeAccess("save_role", payload);
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Could not save role."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={draft.id ? `Edit ${draft.label}` : "Create custom role"}
      close={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Role name</Label>
            <Input
              required
              minLength={2}
              value={draft.label}
              onChange={(event) =>
                setDraft({ ...draft, label: event.target.value })
              }
            />
          </div>
          <div>
            <Label>Operating company</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={draft.tenant_id ?? 1}
              onChange={(event) =>
                setDraft({ ...draft, tenant_id: Number(event.target.value) })
              }
            >
              {companyOptions.map((tenant) => (
                <option key={tenant.id} value={tenant.id}>
                  {tenant.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label>Description</Label>
          <Input
            value={draft.description}
            onChange={(event) =>
              setDraft({ ...draft, description: event.target.value })
            }
          />
        </div>
        <div className="max-h-[45vh] overflow-auto rounded-md border">
          {groupByModule(permissions).map(([module, modulePermissions]) => (
            <ModulePermissionRow
              key={module}
              module={module}
              permissions={modulePermissions}
              granted={granted}
              onChange={(updates) =>
                setDraft({
                  ...draft,
                  permissions: applyGrantUpdates(draft.permissions, updates),
                })
              }
            />
          ))}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions onClose={onClose} busy={busy} submitLabel="Save role" />
      </form>
    </Modal>
  );
}
