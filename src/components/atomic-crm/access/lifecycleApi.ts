import { getSupabaseClient } from "../providers/supabase/supabase";
import { invokeAccess } from "./accessApi";

export type OffboardingCounts = Partial<
  Record<
    | "leads"
    | "deals"
    | "contacts"
    | "organizations"
    | "tasks"
    | "recurring_tasks"
    | "projects"
    | "direct_reports"
    | "departments",
    number
  >
>;

export interface AccessRequest {
  id: number;
  tenant_id: number;
  requester_user_id: string;
  permission_key: string;
  reason: string;
  requested_until: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  granted_until: string | null;
  created_at: string;
}

export interface AccessReview {
  id: number;
  tenant_id: number;
  started_by: string;
  started_at: string;
  completed_at: string | null;
}

export interface AccessReviewItem {
  id: number;
  review_id: number;
  user_id: string;
  role_label: string | null;
  effective_to: string | null;
  decision: "keep" | "revoke" | null;
  reviewed_at: string | null;
  note: string | null;
}

const fail = (error: { message: string } | null): void => {
  if (error) throw new Error(error.message);
};

// ----- Edge function (needs the service role on the server) -----

export const getOffboardingPreview = async (
  userId: string,
): Promise<OffboardingCounts> =>
  (
    await invokeAccess<{ data: OffboardingCounts }>("offboarding_preview", {
      user_id: userId,
    })
  ).data;

export const offboardUser = async (input: {
  userId: string;
  handoverTo: string;
  reason: string;
}): Promise<OffboardingCounts> =>
  (
    await invokeAccess<{ moved: OffboardingCounts }>("offboard_user", {
      user_id: input.userId,
      handover_to: input.handoverTo,
      reason: input.reason,
    })
  ).moved;

export const decideAccessRequest = async (input: {
  requestId: number;
  approve: boolean;
  note: string;
  grantedUntil: string | null;
}): Promise<void> => {
  await invokeAccess("decide_access_request", {
    request_id: input.requestId,
    approve: input.approve,
    note: input.note,
    granted_until: input.grantedUntil,
  });
};

// ----- Database functions callable by the signed-in person -----

/** Ends memberships whose end date passed; safe to call on page load. */
export const expireMemberships = async (): Promise<number> => {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_expire_memberships",
  );
  fail(error);
  return Number(data ?? 0);
};

export const requestAccess = async (input: {
  tenantId: number;
  permissionKey: string;
  reason: string;
  until: string | null;
}): Promise<number> => {
  const { data, error } = await getSupabaseClient().rpc("crm_request_access", {
    _tenant_id: input.tenantId,
    _permission_key: input.permissionKey,
    _reason: input.reason,
    _requested_until: input.until,
  });
  fail(error);
  return Number(data);
};

export const cancelAccessRequest = async (requestId: number): Promise<void> => {
  const { error } = await getSupabaseClient().rpc("crm_cancel_access_request", {
    _request_id: requestId,
  });
  fail(error);
};

/** Requests visible to the caller: their own, plus their companies' if they manage users. */
export const listAccessRequests = async (): Promise<AccessRequest[]> => {
  const { data, error } = await getSupabaseClient()
    .from("access_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  fail(error);
  return (data ?? []) as AccessRequest[];
};

/**
 * Calls `onChange` whenever an access request the caller may see is created
 * or decided, so the Requests tab and "My requests" stay current without a
 * reload. Row-level security limits which changes are delivered.
 */
export const subscribeToAccessRequests = (
  onChange: () => void,
): (() => void) => {
  const supabase = getSupabaseClient();
  const channel = supabase
    .channel(`access-requests:${crypto.randomUUID()}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "access_requests" },
      () => onChange(),
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
};

/**
 * The permissions worth offering on "Request access" for one company: every
 * known permission the person does not already hold there. A group-level
 * grant (tenant null) counts in every company.
 */
export const permissionsToRequest = (
  allKeys: readonly string[],
  held: ReadonlyArray<{ tenant_id: number | null; permission_key: string }>,
  tenantId: number,
): string[] => {
  const owned = new Set(
    held
      .filter(
        (row) => row.tenant_id == null || Number(row.tenant_id) === tenantId,
      )
      .map((row) => row.permission_key),
  );
  return allKeys.filter((key) => !owned.has(key));
};

/** (tenant, permission) pairs the signed-in person holds right now. */
export const listMyPermissions = async (): Promise<
  Array<{ tenant_id: number | null; permission_key: string }>
> => {
  const { data, error } = await getSupabaseClient().rpc("crm_my_permissions");
  fail(error);
  return (data ?? []) as Array<{
    tenant_id: number | null;
    permission_key: string;
  }>;
};

export const listAccessReviews = async (): Promise<AccessReview[]> => {
  const { data, error } = await getSupabaseClient()
    .from("access_reviews")
    .select("*")
    .order("started_at", { ascending: false })
    .limit(50);
  fail(error);
  return (data ?? []) as AccessReview[];
};

export const listAccessReviewItems = async (
  reviewId: number,
): Promise<AccessReviewItem[]> => {
  const { data, error } = await getSupabaseClient()
    .from("access_review_items")
    .select("*")
    .eq("review_id", reviewId)
    .order("id");
  fail(error);
  return (data ?? []) as AccessReviewItem[];
};

export const startAccessReview = async (tenantId: number): Promise<number> => {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_start_access_review",
    { _tenant_id: tenantId },
  );
  fail(error);
  return Number(data);
};

export const reviewAccessItem = async (
  itemId: number,
  decision: "keep" | "revoke",
  note: string,
): Promise<void> => {
  const { error } = await getSupabaseClient().rpc("crm_review_access_item", {
    _item_id: itemId,
    _decision: decision,
    _note: note,
  });
  fail(error);
};

/** "audit.list" -> "Audit log · list" style label for people, not keys. */
export const permissionLabel = (key: string): string => {
  const [module, action] = key.split(".");
  const name = module.replaceAll("_", " ");
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} · ${action}`;
};
