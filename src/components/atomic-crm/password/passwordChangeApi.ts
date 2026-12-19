import { getSupabaseClient } from "../providers/supabase/supabase";

export const MUST_CHANGE_PASSWORD_KEY = "must-change-password";

/**
 * True while the person still signs in with a password an admin set for them.
 * A convenience prompt, not a security boundary: the flag lives in the
 * person's own metadata and is cleared when they choose their own password.
 */
export async function loadMustChangePassword(): Promise<boolean> {
  const { data, error } = await getSupabaseClient().auth.getUser();
  if (error) throw error;
  return data.user?.user_metadata?.must_change_password === true;
}

/** Saves the person's own password and clears the first-sign-in prompt. */
export async function chooseOwnPassword(password: string): Promise<void> {
  const { error } = await getSupabaseClient().auth.updateUser({
    password,
    data: { must_change_password: false },
  });
  if (error) throw error;
}
