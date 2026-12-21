import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

import { invokeAccess, type AccessTenant, type UserRow } from "./accessApi";
import { Modal } from "./AccessModal";
import { errorMessage } from "./errorMessage";
import { RoleAccessSummary } from "./RoleAccessSummary";
import { permissionName } from "./permissionNames";
import { displayName } from "./roleSummary";

export interface EffectiveAccessRow {
  tenant_id: number;
  permission_key: string;
  data_scope: string | null;
  source: "role" | "exception" | "administrator";
}

export interface AccessException {
  tenant_id: number | null;
  permission_key: string;
  effect: "allow" | "deny";
  data_scope: string;
  reason: string;
  expires_at: string | null;
}

/** What one person can actually do, per company, as the database enforces it. */
export function UserAccessPanel({
  user,
  companies,
  onChangeRole,
  onAddException,
  onClose,
}: {
  user: UserRow;
  companies: AccessTenant[];
  onChangeRole?: () => void;
  onAddException?: () => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<EffectiveAccessRow[] | null>(null);
  const [exceptions, setExceptions] = useState<AccessException[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    invokeAccess<{ data: EffectiveAccessRow[]; overrides: AccessException[] }>(
      "effective_access",
      { user_id: user.user_id },
    )
      .then((result) => {
        if (cancelled) return;
        setRows(result.data);
        setExceptions(result.overrides);
      })
      .catch((cause) => {
        if (!cancelled)
          setError(errorMessage(cause, "Could not load this person's access."));
      });
    return () => {
      cancelled = true;
    };
  }, [user.user_id]);

  const companyName = (id: number | null) =>
    id === null
      ? "All companies"
      : companies.find((company) => company.id === id)?.name || `Company ${id}`;
  const tenantIds = [...new Set((rows ?? []).map((row) => row.tenant_id))];

  return (
    <Modal title={`Access: ${displayName(user)}`} close={onClose}>
      <div className="space-y-4">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {rows === null && !error && (
          <LoaderCircle
            className="size-5 animate-spin text-muted-foreground"
            aria-label="Loading access"
          />
        )}
        {rows !== null && !tenantIds.length && (
          <p className="text-sm text-muted-foreground">
            No access in the companies you manage.
          </p>
        )}
        {tenantIds.map((tenantId) => {
          const tenantRows = rows!.filter((row) => row.tenant_id === tenantId);
          const role = user.memberships.find(
            (membership) => membership.tenant_id === tenantId,
          )?.access_role?.label;
          return (
            <div key={tenantId} className="space-y-1">
              <h3 className="text-sm font-semibold">
                {companyName(tenantId)}
                {role ? ` · ${role}` : ""}
              </h3>
              <RoleAccessSummary
                grants={tenantRows}
                title={`${tenantRows.length} permissions`}
              />
            </div>
          );
        })}
        {exceptions.length > 0 && (
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">Extra access</h3>
            <ul className="space-y-1 text-sm">
              {exceptions.map((item) => (
                <li
                  key={`${item.tenant_id}-${item.permission_key}`}
                  className="rounded-md border p-2"
                >
                  <span className="font-medium">
                    {item.effect === "allow" ? "Allowed" : "Blocked"}:{" "}
                    {permissionName(item.permission_key)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {companyName(item.tenant_id)} · {item.reason}
                    {item.expires_at
                      ? ` · until ${new Date(item.expires_at).toLocaleDateString()}`
                      : " · no end date"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {onAddException && (
            <Button variant="outline" onClick={onAddException}>
              Give extra access
            </Button>
          )}
          {onChangeRole && <Button onClick={onChangeRole}>Change role</Button>}
        </div>
      </div>
    </Modal>
  );
}
