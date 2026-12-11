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
  if (byUserId.data) return byUserId.data;

  // Older QA records may have a missing user_id link but a verified email.
  // Resolve that legacy profile without changing ownership implicitly.
  if (!user.email) return null;
  const byEmail = await supabaseAdmin
    .from("sales")
    .select("*")
    .eq("email", user.email)
    .maybeSingle();
  if (byEmail.error) throw byEmail.error;
  return byEmail.data;
};
