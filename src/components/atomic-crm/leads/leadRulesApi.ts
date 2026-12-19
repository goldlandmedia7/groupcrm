import { getSupabaseClient } from "../providers/supabase/supabase";

/** Lead sources, as stored on leads (the Add lead form uses the same values). */
export const LEAD_SOURCES = [
  { value: "website", label: "Website form" },
  { value: "meta", label: "Meta campaign" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "call", label: "Call" },
  { value: "referral", label: "Referral" },
  { value: "manual", label: "Manual entry" },
] as const;

export const RULE_NAME_MAX = 80;

export const sourceLabel = (source: string | null): string =>
  source == null
    ? "Any source"
    : (LEAD_SOURCES.find((item) => item.value === source)?.label ?? source);

export interface LeadAssignmentRule {
  id: number;
  tenant_id: number;
  name: string;
  source: string | null;
  assignee_user_ids: string[];
  is_active: boolean;
  position: number;
  next_index: number;
  last_assigned_at: string | null;
}

export interface RuleCandidate {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  role_label: string | null;
}

export interface RuleDraft {
  name: string;
  source: string | null;
  assignee_user_ids: string[];
}

export const candidateName = (person: RuleCandidate | undefined): string =>
  person
    ? [person.first_name, person.last_name].filter(Boolean).join(" ") ||
      person.email ||
      "Unnamed"
    : "Someone without access";

const fail = (error: { message?: string } | null, fallback: string): never => {
  throw new Error(error?.message || fallback);
};

const RULE_COLUMNS =
  "id, tenant_id, name, source, assignee_user_ids, is_active, position, next_index, last_assigned_at";

export async function canManageLeadRules(tenantId: number): Promise<boolean> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_can_manage_lead_rules",
    { _tenant_id: tenantId },
  );
  if (error) fail(error, "Could not check your lead permissions");
  return data === true;
}

export async function listLeadRules(
  tenantId: number,
): Promise<LeadAssignmentRule[]> {
  const { data, error } = await getSupabaseClient()
    .from("lead_assignment_rules")
    .select(RULE_COLUMNS)
    .eq("tenant_id", tenantId)
    .order("source", { ascending: true, nullsFirst: false })
    .order("position")
    .order("id");
  if (error) fail(error, "Could not load the assignment rules");
  return (data ?? []) as LeadAssignmentRule[];
}

export async function listRuleCandidates(
  tenantId: number,
): Promise<RuleCandidate[]> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_lead_rule_candidates",
    { _tenant_id: tenantId },
  );
  if (error) fail(error, "Could not load the people who can take leads");
  return (data ?? []) as RuleCandidate[];
}

export async function createLeadRule(
  tenantId: number,
  draft: RuleDraft,
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("lead_assignment_rules")
    .insert({ tenant_id: tenantId, ...draft });
  if (error) fail(error, "Could not save the rule");
}

export async function updateLeadRule(
  id: number,
  changes: Partial<RuleDraft> & { is_active?: boolean },
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("lead_assignment_rules")
    .update(changes)
    .eq("id", id);
  if (error) fail(error, "Could not save the rule");
}

export async function deleteLeadRule(id: number): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("lead_assignment_rules")
    .delete()
    .eq("id", id);
  if (error) fail(error, "Could not delete the rule");
}

/** Name of the rule that would place a new lead of this source, or null. */
export async function ruleForNewLead(
  tenantId: number,
  source: string,
): Promise<string | null> {
  const { data, error } = await getSupabaseClient().rpc("crm_lead_rule_for", {
    _tenant_id: tenantId,
    _source: source || "manual",
  });
  if (error) fail(error, "Could not check the assignment rules");
  return typeof data === "string" && data ? data : null;
}
