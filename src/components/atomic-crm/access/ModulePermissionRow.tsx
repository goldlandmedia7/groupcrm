import { actionName, moduleName } from "./permissionNames";
import type { Grant, GrantUpdate, PermissionDefinition } from "./roleGrants";
import {
  SCOPE_HINTS,
  SCOPE_LABELS,
  isRecordScopedPermission,
  scopeOptionsFor,
  type DataScope,
} from "./scopes";

const SCOPE_ORDER: DataScope[] = [
  "own",
  "team",
  "department",
  "tenant",
  "group",
];

/** The widest scope among the module's allowed grants (what the row shows). */
const moduleScope = (grants: Grant[]): DataScope => {
  const scopes = grants
    .filter((grant) => grant.allowed)
    .map((grant) => grant.data_scope as DataScope);
  return (
    scopes.sort((a, b) => SCOPE_ORDER.indexOf(b) - SCOPE_ORDER.indexOf(a))[0] ??
    "tenant"
  );
};

export function ModulePermissionRow({
  module,
  permissions,
  granted,
  onChange,
}: {
  module: string;
  permissions: PermissionDefinition[];
  granted: Map<string, Grant>;
  onChange: (updates: GrantUpdate[]) => void;
}) {
  const grants = permissions
    .map((permission) => granted.get(permission.permission_key))
    .filter((grant): grant is Grant => grant !== undefined);
  const scope = moduleScope(grants);
  const scoped = isRecordScopedPermission(`${module}.list`);
  const anyAllowed = grants.some((grant) => grant.allowed);
  // System roles may carry group scope; keep it visible instead of hiding it.
  const scopeOptions =
    scope === "group"
      ? [...scopeOptionsFor(`${module}.list`), "group" as const]
      : scopeOptionsFor(`${module}.list`);

  const toggle = (permission: PermissionDefinition, allowed: boolean) =>
    onChange([
      {
        permission_key: permission.permission_key,
        allowed,
        data_scope: granted.get(permission.permission_key)?.data_scope ?? scope,
      },
    ]);

  const setScope = (nextScope: DataScope) =>
    onChange(
      permissions.map((permission) => ({
        permission_key: permission.permission_key,
        allowed: granted.get(permission.permission_key)?.allowed ?? false,
        data_scope: nextScope,
      })),
    );

  return (
    <div className="border-b px-3 py-2.5 last:border-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{moduleName(module)}</span>
        {scoped && anyAllowed && (
          <select
            aria-label={`${moduleName(module)} records visible`}
            title={SCOPE_HINTS[scope]}
            className="h-9 rounded-md border bg-background px-2 text-xs"
            value={scope}
            onChange={(event) => setScope(event.target.value as DataScope)}
          >
            {scopeOptions.map((option) => (
              <option key={option} value={option}>
                {SCOPE_LABELS[option]}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {permissions.map((permission) => (
          <label
            key={permission.permission_key}
            className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-muted-foreground"
            title={permission.description}
          >
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary"
              checked={granted.get(permission.permission_key)?.allowed || false}
              aria-label={`Allow ${moduleName(module)} · ${actionName(permission.action)}`}
              onChange={(event) => toggle(permission, event.target.checked)}
            />
            {actionName(permission.action)}
          </label>
        ))}
      </div>
    </div>
  );
}
