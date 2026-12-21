import { Label } from "@/components/ui/label";

import type { AccessRole } from "./accessApi";
import { RoleAccessSummary } from "./RoleAccessSummary";
import { ADMIN_ROLE_HINT, canGrantRole, ROLE_GUIDE } from "./roleSummary";

/**
 * Role picker that says who each role is for and what it can do. Roles the
 * current admin may not grant are listed but disabled.
 */
export function RoleSelect({
  id,
  roles,
  value,
  isSuperAdmin,
  onChange,
}: {
  id: string;
  roles: AccessRole[];
  value: string;
  isSuperAdmin: boolean;
  onChange: (roleId: string) => void;
}) {
  const selected = roles.find((role) => String(role.id) === value);
  const guide = selected
    ? ROLE_GUIDE[selected.role_key] || selected.description
    : "";
  return (
    <div className="space-y-2">
      <div>
        <Label htmlFor={id}>Role *</Label>
        <select
          id={id}
          className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
          value={value}
          required
          aria-describedby={guide ? `${id}-guide` : undefined}
          onChange={(event) => onChange(event.target.value)}
        >
          {roles.map((role) => {
            const allowed = canGrantRole(role, isSuperAdmin);
            return (
              <option key={role.id} value={role.id} disabled={!allowed}>
                {allowed ? role.label : `${role.label} (${ADMIN_ROLE_HINT})`}
              </option>
            );
          })}
        </select>
        {guide && (
          <p id={`${id}-guide`} className="mt-1 text-xs text-muted-foreground">
            {guide}
          </p>
        )}
      </div>
      {selected && <RoleAccessSummary grants={selected.permissions} />}
    </div>
  );
}
