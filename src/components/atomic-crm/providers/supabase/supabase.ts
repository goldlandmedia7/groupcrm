import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";

let supabaseClient: SupabaseClient | null = null;

export const getSupabaseClient = () => {
  if (!supabaseClient) {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "";
    let envTag = import.meta.env.MODE || "dev";
    try {
      if (supabaseUrl) {
        envTag = `${envTag}-${new URL(supabaseUrl).hostname.split(".")[0]}`;
      }
    } catch {
      // Fallback to MODE
    }

    supabaseClient = createClient(
      supabaseUrl,
      import.meta.env.VITE_SB_PUBLISHABLE_KEY,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: `sb-groupcrm-${envTag}-auth-token`,
        },
      },
    );

    supabaseClient.auth.onAuthStateChange((event, session) => {
      console.warn("[AUTH TRACE] onAuthStateChange:", event, {
        hasSession: Boolean(session),
        userId: session?.user?.id ?? null,
      });
    });
  }
  return supabaseClient;
};
