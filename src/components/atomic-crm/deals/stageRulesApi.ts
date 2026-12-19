import { getSupabaseClient } from "../providers/supabase/supabase";

/** What a stage rule can require, as the database knows it. */
export const STAGE_REQUIREMENTS = [
  { value: "amount", label: "Amount" },
  { value: "expected_closing_date", label: "Expected closing date" },
  { value: "company_id", label: "Client organisation" },
  { value: "contact_ids", label: "Contact" },
  { value: "description", label: "Description" },
  { value: "reason", label: "Reason" },
  { value: "quotation", label: "Quotation" },
] as const;

export type StageRequirement = (typeof STAGE_REQUIREMENTS)[number]["value"];

export const requirementLabel = (value: string): string =>
  STAGE_REQUIREMENTS.find((item) => item.value === value)?.label ?? value;

export interface DealStageRule {
  id: number;
  tenant_id: number;
  to_stage: string;
  required_fields: StageRequirement[];
  is_active: boolean;
}

const fail = (error: { message?: string } | null, fallback: string): never => {
  throw new Error(error?.message || fallback);
};

export async function canManageDealRules(tenantId: number): Promise<boolean> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_can_manage_deal_rules",
    { _tenant_id: tenantId },
  );
  if (error) fail(error, "Could not check your deal permissions");
  return data === true;
}

export async function listStageRules(
  tenantId: number,
): Promise<DealStageRule[]> {
  const { data, error } = await getSupabaseClient()
    .from("deal_stage_rules")
    .select("id, tenant_id, to_stage, required_fields, is_active")
    .eq("tenant_id", tenantId);
  if (error) fail(error, "Could not load the stage rules");
  return (data ?? []) as DealStageRule[];
}

export async function saveStageRule(
  tenantId: number,
  existing: DealStageRule | undefined,
  stage: string,
  required: StageRequirement[],
  isActive: boolean,
): Promise<void> {
  const client = getSupabaseClient();
  const { error } = existing
    ? await client
        .from("deal_stage_rules")
        .update({ required_fields: required, is_active: isActive })
        .eq("id", existing.id)
    : await client.from("deal_stage_rules").insert({
        tenant_id: tenantId,
        to_stage: stage,
        required_fields: required,
        is_active: isActive,
      });
  if (error) fail(error, "Could not save the stage rule");
}

export async function deleteStageRule(id: number): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("deal_stage_rules")
    .delete()
    .eq("id", id);
  if (error) fail(error, "Could not remove the stage rule");
}

/** What the deal still needs before it can enter `stage` (empty = can move). */
export async function checkDealStage(
  dealId: number | string,
  stage: string,
): Promise<string[]> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_deal_stage_check",
    { _deal_id: Number(dealId), _stage: stage },
  );
  if (error) fail(error, "Could not check the stage rules");
  return Array.isArray(data) ? (data as string[]) : [];
}
