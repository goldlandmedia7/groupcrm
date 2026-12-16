import { type User } from "jsr:@supabase/supabase-js@2";
import { supabaseAdmin } from "./supabaseAdmin.ts";

/**
 * Get the sale associated to the provided user.
 */
export const getUserSale = async (user: User) => {
  const byUserId = await supabaseAdmin
    .from("sales")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (byUserId.error) throw byUserId.error;
  if (byUserId.data) {
    // Never let a legacy-email fallback override an explicitly linked CRM
    // account that has been disabled, suspended, or deactivated.
    return byUserId.data;
  }

  // Older QA records may have a missing user_id link but a verified email.
  // Resolve that legacy profile without changing ownership implicitly.
  if (!user.email) return null;
  const byEmail = await supabaseAdmin
    .from("sales")
    .select("*")
    .eq("email", user.email)
    .maybeSingle();
  if (byEmail.error) throw byEmail.error;
  if (!byEmail.data || byEmail.data.user_id) return null;

  // Only link a verified identity to an unlinked legacy profile, and persist
  // the link so subsequent requests resolve by the immutable auth user id.
  const { data: linkedSale, error: linkError } = await supabaseAdmin
    .from("sales")
    .update({ user_id: user.id })
    .eq("id", byEmail.data.id)
    .is("user_id", null)
    .select("*")
    .maybeSingle();
  if (linkError) throw linkError;
  return linkedSale;
};
