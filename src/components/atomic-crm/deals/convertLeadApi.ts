import { getSupabaseClient } from "../providers/supabase/supabase";
import type { Deal, Project, ProjectMilestone } from "../types";
import type { ConvertLeadInput } from "./convertLeadSchema";

/**
 * Converts a lead into a project through the database, which checks the
 * advance payment, refuses a second conversion, creates the project and moves
 * the lead to Won in one transaction, with the caller's own permissions.
 */
export const convertLeadToProject = async (
  deal: Pick<Deal, "id">,
  input: ConvertLeadInput,
  milestones: ProjectMilestone[],
): Promise<Project> => {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_convert_deal_to_project",
    {
      _deal_id: Number(deal.id),
      _advance_amount: input.advanceAmount,
      _advance_paid_on: input.advancePaidOn,
      _advance_method: input.advanceMethod,
      _advance_reference: input.advanceReference || null,
      _contract_value: input.contractValue,
      _target_date: input.targetDate,
      _site_location: input.siteLocation,
      _scope: input.scope || null,
      _engineer_id: input.engineerId ? Number(input.engineerId) : null,
      _milestones: milestones,
    },
  );
  if (error) throw new Error(error.message);
  return data as Project;
};
