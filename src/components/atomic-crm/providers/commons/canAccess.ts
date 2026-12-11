// FIXME: This should be exported from the ra-core package
type CanAccessParams<
  RecordType extends Record<string, any> = Record<string, any>,
> = {
  action: string;
  resource: string;
  record?: RecordType;
};

export type RoleFamily =
  | "admin"
  | "manager_full"
  | "accountant"
  | "sales"
  | "lead_gen"
  | "marketing"
  | "engineer_site"
  | "designer"
  | "approvals"
  | "hr"
  | "user";

/** Resolve the auth.users UUID without confusing it with a sales profile ID. */
export function getAuthUserId(
  identity?: {
    user_id?: unknown;
    id?: unknown;
  } | null,
): string | undefined {
  const candidate = identity?.user_id ?? identity?.id;
  return typeof candidate === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      candidate,
    )
    ? candidate
    : undefined;
}

/**
 * Resolve a user's canonical RoleFamily from their profile attributes.
 */
export function resolveRoleFamily(profile?: {
  administrator?: boolean;
  role_key?: string;
  role_name?: string;
  department?: string;
}): RoleFamily {
  if (!profile) return "user";
  if (profile.administrator) return "admin";
  if (profile.role_key && profile.role_key in ROLE_ALLOW_MAP) {
    return profile.role_key as RoleFamily;
  }

  const role = (profile.role_name || "").toLowerCase();
  const dept = (profile.department || "").toLowerCase();

  if (role.includes("managing director") || role.includes("general manager")) {
    return "manager_full";
  }
  if (role.includes("accountant") || dept.includes("finance")) {
    return "accountant";
  }
  if (role.includes("hr") || dept.includes("human resources")) {
    return "hr";
  }
  if (
    role.includes("lead generation") ||
    role.includes("customer relations") ||
    dept.includes("inbound leads") ||
    dept.includes("client servicing")
  ) {
    return "lead_gen";
  }
  if (role.includes("marketing") || dept.includes("digital marketing")) {
    return "marketing";
  }
  if (
    role.includes("approvals") ||
    (dept.includes("authority approvals") && !dept.includes("site"))
  ) {
    return "approvals";
  }
  if (
    role.includes("architect") ||
    role.includes("designer") ||
    dept.includes("design")
  ) {
    return "designer";
  }
  if (
    role.includes("engineer") ||
    role.includes("foreman") ||
    role.includes("project manager") ||
    dept.includes("mep") ||
    dept.includes("site")
  ) {
    return "engineer_site";
  }
  if (role.includes("sales") || dept.includes("sales")) {
    return "sales";
  }

  return "user";
}

// Least-privilege base resources shared by authenticated active staff
const BASE_STAFF_RESOURCES = [
  "my-day",
  "tasks",
  "messages",
  "conversations",
  "feed_posts",
  "meetings",
  "contacts",
  "contact_notes",
  "tags",
];

const PROJECT_DELIVERY_RESOURCES = [
  ...BASE_STAFF_RESOURCES,
  "projects",
  "portals",
  "companies",
];

const SALES_PIPELINE_RESOURCES = [
  ...BASE_STAFF_RESOURCES,
  "deals",
  "leads",
  "deal_notes",
  "companies",
];

const ROLE_ALLOW_MAP: Record<RoleFamily, Set<string>> = {
  admin: new Set(["*"]),
  manager_full: new Set(["*"]),
  accountant: new Set([
    ...PROJECT_DELIVERY_RESOURCES,
    "quotes",
    "quotations",
    "invoices",
    "performance",
  ]),
  hr: new Set([...BASE_STAFF_RESOURCES, "performance", "sales"]),
  sales: new Set([
    ...SALES_PIPELINE_RESOURCES,
    "projects",
    "quotes",
    "quotations",
    "performance",
  ]),
  lead_gen: new Set(SALES_PIPELINE_RESOURCES),
  marketing: new Set([...SALES_PIPELINE_RESOURCES, "performance"]),
  engineer_site: new Set(PROJECT_DELIVERY_RESOURCES),
  designer: new Set(PROJECT_DELIVERY_RESOURCES),
  approvals: new Set(PROJECT_DELIVERY_RESOURCES),
  // Least-privilege fallback: only basic personal workspace & comms
  user: new Set(BASE_STAFF_RESOURCES),
};

export const canAccess = <
  RecordType extends Record<string, any> = Record<string, any>,
>(
  role: string,
  params: CanAccessParams<RecordType>,
) => {
  const normalizedRole = (role in ROLE_ALLOW_MAP ? role : "user") as RoleFamily;
  const allowed = ROLE_ALLOW_MAP[normalizedRole];

  if (allowed.has("*")) {
    return true;
  }

  return allowed.has(params.resource);
};

/**
 * Evaluate resource access directly from a user profile across both auth adapters.
 */
export function canAccessProfile<
  RecordType extends Record<string, any> = Record<string, any>,
>(
  profile:
    | {
        administrator?: boolean;
        disabled?: boolean;
        role_key?: string;
        role_name?: string;
        department?: string;
      }
    | null
    | undefined,
  params: CanAccessParams<RecordType>,
): boolean {
  if (!profile || profile.disabled) return false;
  return canAccess(resolveRoleFamily(profile), params);
}

/**
 * Produce a uniform UserIdentity across Supabase and FakeRest auth adapters.
 */
export function toCrmIdentity(sale: {
  id: string | number;
  user_id?: string;
  first_name: string;
  last_name: string;
  avatar?: { src?: string } | null;
  email?: string;
  administrator?: boolean;
  role_name?: string;
  job_title?: string;
  department?: string;
  tenant_ids?: string[];
}) {
  return {
    id: sale.id,
    // Keep the auth.users UUID distinct from the sales profile's numeric ID.
    // Database ownership columns (for example messages.sender_id) reference
    // auth.users, while CRM routes and records use sales.id.
    user_id: sale.user_id,
    fullName: `${sale.first_name} ${sale.last_name}`,
    avatar: sale.avatar?.src,
    email: sale.email,
    role: sale.role_name || (sale.administrator ? "Administrator" : "Employee"),
    title: sale.job_title || sale.department,
    tenants: sale.tenant_ids || ["goldland", "abbadi", "casavera"],
  };
}
