import { DATA_SCOPES, SCOPE_LABELS, type DataScope } from "./scopes";

/**
 * Permissions that make someone an administrator: managing users or roles.
 * Mirrors public.crm_is_admin_grant (migration 20261218180000).
 */
export const ADMIN_GRANT = /^(users|roles)\.(manage|create|edit|delete)$/;

export interface GrantLike {
  permission_key: string;
  data_scope: string | null;
  /** Missing means allowed (effective-access rows only list what is allowed). */
  allowed?: boolean;
}

export type AccessVerb = "view" | "add" | "edit" | "delete" | "export";

export interface ModuleAccess {
  module: string;
  label: string;
  verbs: AccessVerb[];
  /** Has every verb, or the module's manage permission. */
  full: boolean;
  /** The broadest data scope granted in this module. */
  scope: DataScope | null;
}

const VERB_BY_ACTION: Record<string, AccessVerb> = {
  list: "view",
  show: "view",
  view: "view",
  create: "add",
  edit: "edit",
  delete: "delete",
  export: "export",
};
const VERB_ORDER: AccessVerb[] = ["view", "add", "edit", "delete", "export"];
const SCOPE_RANK = new Map<string, number>(
  DATA_SCOPES.map((scope, index) => [scope, index]),
);

export const moduleLabel = (module: string): string => {
  const words = module.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** True when a role (or any grant list) includes an administrator permission. */
export const grantsAdminPowers = (grants: GrantLike[]): boolean =>
  grants.some(
    (grant) =>
      grant.allowed !== false && ADMIN_GRANT.test(grant.permission_key),
  );

export const ADMIN_ROLE_HINT = "Only a Super Admin can grant this role";

/** Admin roles can be granted only by a Super Admin (enforced by the database too). */
export const canGrantRole = (
  role: { permissions: GrantLike[] },
  isSuperAdmin: boolean,
): boolean => isSuperAdmin || !grantsAdminPowers(role.permissions);

/** One entry per module the grants open, sorted by name. */
export function summarizeGrants(grants: GrantLike[]): ModuleAccess[] {
  const modules = new Map<
    string,
    { verbs: Set<AccessVerb>; manage: boolean; scope: DataScope | null }
  >();
  for (const grant of grants) {
    if (grant.allowed === false) continue;
    const [module, action] = grant.permission_key.split(".");
    if (!module || !action) continue;
    const entry = modules.get(module) ?? {
      verbs: new Set<AccessVerb>(),
      manage: false,
      scope: null,
    };
    if (action === "manage") entry.manage = true;
    const verb = VERB_BY_ACTION[action];
    if (verb) entry.verbs.add(verb);
    const scope = grant.data_scope as DataScope | null;
    if (
      scope &&
      SCOPE_RANK.has(scope) &&
      (entry.scope === null ||
        (SCOPE_RANK.get(scope) ?? 0) > (SCOPE_RANK.get(entry.scope) ?? 0))
    ) {
      entry.scope = scope;
    }
    modules.set(module, entry);
  }
  return [...modules.entries()]
    .map(([module, entry]) => {
      const verbs = VERB_ORDER.filter((verb) => entry.verbs.has(verb));
      return {
        module,
        label: moduleLabel(module),
        verbs,
        full:
          entry.manage ||
          ["view", "add", "edit", "delete"].every((verb) =>
            entry.verbs.has(verb as AccessVerb),
          ),
        scope: entry.scope,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** "view, add, edit · Own records" or "Full access · Whole company". */
export function describeModuleAccess(access: ModuleAccess): string {
  const what = access.full
    ? "Full access"
    : access.verbs.join(", ") || "manage";
  return access.scope ? `${what} · ${SCOPE_LABELS[access.scope]}` : what;
}

/** Who each built-in role is meant for; shown when adding someone. */
export const ROLE_GUIDE: Record<string, string> = {
  super_admin: "Group owner or IT. Everything, in all three companies.",
  company_admin:
    "Company GM or director. Runs one company, including its users.",
  company_manager: "Department head. Manages their department's work.",
  accountant: "Finance staff. Quotes, invoices and payments.",
  hr: "HR officer. Staff records, without managing logins.",
  sales: "Sales executive. Their own leads, deals and contacts.",
  lead_gen: "Telecaller or lead generation. Their own leads.",
  marketing: "Marketing. Campaigns, with read-only leads.",
  site_engineer: "Site engineer. Assigned projects and tasks.",
  designer: "Designer. Assigned projects.",
  approvals: "Approver. Approval queues.",
  viewer: "Read-only, for auditors or owners who only watch.",
};

/** A readable name; profiles created without one show the email instead. */
export function displayName(user: {
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
}): string {
  const parts = [user.first_name, user.last_name]
    .map((part) => (part ?? "").trim())
    .filter((part) => part && part !== "Pending");
  return parts.join(" ") || user.email || "Unnamed user";
}
