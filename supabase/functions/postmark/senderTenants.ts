import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";

type Membership = {
  tenant_id: number;
  is_default: boolean;
  effective_from: string | null;
  effective_to: string | null;
};

/**
 * The operating companies the sender works in, their main one first. Empty when
 * they work in none, or in several without a main one: the company of a new
 * contact is then unknown and must not be guessed.
 */
export const findSenderTenantIds = async (
  userId: string,
): Promise<number[]> => {
  const { data, error } = await supabaseAdmin
    .from("tenant_memberships")
    .select("tenant_id, is_default, effective_from, effective_to")
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) {
    throw new Error(`Could not fetch memberships: ${error.message}`);
  }

  const now = Date.now();
  const live = ((data ?? []) as Membership[]).filter(
    ({ effective_from, effective_to }) =>
      (!effective_from || Date.parse(effective_from) <= now) &&
      (!effective_to || Date.parse(effective_to) > now),
  );
  const main = live.length === 1 ? live[0] : live.find((m) => m.is_default);
  if (!main) return [];
  return [
    main.tenant_id,
    ...live.filter((m) => m !== main).map((m) => m.tenant_id),
  ];
};
