import { useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { userAccessOverrideSchema } from "./accessSchemas";
import { invokeAccess, type AccessTenant, type UserRow } from "./accessApi";
import { actionName, moduleName } from "./permissionNames";
import { SCOPE_LABELS, scopeOptionsFor, type DataScope } from "./scopes";
import { Modal, ModalActions } from "./AccessModal";
import { errorMessage } from "../misc/validation/formErrors";

export function OverrideDialog({
  user,
  tenants: companyOptions,
  defaultTenantId,
  permissions,
  onClose,
  onSaved,
}: {
  user: UserRow;
  tenants: AccessTenant[];
  defaultTenantId: number;
  permissions: Array<{
    permission_key: string;
    module: string;
    action: string;
    description: string;
  }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [tenantId, setTenantId] = useState(String(defaultTenantId));
  const [permissionKey, setPermissionKey] = useState(
    permissions[0]?.permission_key || "",
  );
  const [effect, setEffect] = useState<"allow" | "deny">("deny");
  const [dataScope, setDataScope] = useState<DataScope>("tenant");
  const scopeOptions = scopeOptionsFor(permissionKey);
  // A scope picked for another permission may not apply to this one.
  const effectiveScope = scopeOptions.includes(dataScope)
    ? dataScope
    : "tenant";
  const [reason, setReason] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = userAccessOverrideSchema.parse({
        user_id: user.user_id,
        tenant_id: Number(tenantId),
        permission_key: permissionKey,
        effect,
        data_scope: effectiveScope,
        reason,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      });
      await invokeAccess("save_override", payload);
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Could not save the extra access."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Extra access · ${user.first_name} ${user.last_name}`}
      close={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        <div>
          <Label>Operating company</Label>
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={tenantId}
            onChange={(event) => setTenantId(event.target.value)}
          >
            {companyOptions.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                {tenant.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label>Permission</Label>
          <select
            required
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={permissionKey}
            onChange={(event) => setPermissionKey(event.target.value)}
          >
            {permissions.map((permission) => (
              <option
                key={permission.permission_key}
                value={permission.permission_key}
              >
                {moduleName(permission.module)} ·{" "}
                {actionName(permission.action)}
                {permission.description ? ` (${permission.description})` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Decision</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={effect}
              onChange={(event) =>
                setEffect(event.target.value as "allow" | "deny")
              }
            >
              <option value="deny">Deny permission</option>
              <option value="allow">Allow permission</option>
            </select>
          </div>
          <div>
            <Label>Which records</Label>
            <select
              aria-label="Which records"
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={effectiveScope}
              onChange={(event) =>
                setDataScope(event.target.value as DataScope)
              }
            >
              {scopeOptions.map((scope) => (
                <option key={scope} value={scope}>
                  {SCOPE_LABELS[scope]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label>Reason *</Label>
          <Input
            minLength={5}
            maxLength={500}
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Why does this person need it?"
          />
        </div>
        <div>
          <Label>Ends on (optional)</Label>
          <Input
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Permission grants are limited to the permissions and scopes you hold.
          Denials take precedence over role grants.
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions
          onClose={onClose}
          busy={busy}
          submitLabel="Save extra access"
        />
      </form>
    </Modal>
  );
}
