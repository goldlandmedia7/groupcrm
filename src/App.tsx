import { useEffect, useState } from "react";
import { CRM } from "@/components/atomic-crm/root/CRM";
import {
  authProvider as fakeAuthProvider,
  dataProvider as fakeDataProvider,
} from "@/components/atomic-crm/providers/fakerest";
import {
  getAuthProvider as getSupabaseAuthProvider,
  getDataProvider as getSupabaseDataProvider,
} from "@/components/atomic-crm/providers/supabase";
import { memoryStore } from "ra-core";

const isDemo = import.meta.env.VITE_IS_DEMO === "true";
const isProd = import.meta.env.PROD;

/**
 * Group CRM Root Application Component
 *
 * Implements strict fail-closed security in production:
 * - Production builds will NEVER fall back to in-memory fake data.
 * - Missing backend configuration in production halts execution immediately.
 * - In local development only, if a local Supabase instance (127.0.0.1/localhost)
 *   is configured but offline, automatically falls back to the local fakerest provider
 *   so developers don't hit "Failed to fetch" on login.
 */
const App = () => {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const publishableKey = import.meta.env.VITE_SB_PUBLISHABLE_KEY;

  const isLocalSupabaseUrl =
    typeof supabaseUrl === "string" &&
    (supabaseUrl.includes("127.0.0.1") || supabaseUrl.includes("localhost"));

  const [devBackendMode, setDevBackendMode] = useState<
    "checking" | "supabase" | "fakerest"
  >(() => {
    if (isProd) return "supabase";
    if (isDemo || !supabaseUrl || !publishableKey) return "fakerest";
    if (isLocalSupabaseUrl) return "checking";
    return "supabase";
  });

  // Fail-closed security rule: Production must NEVER run in demo mode
  if (isProd && isDemo) {
    throw new Error(
      "SECURITY_ERROR: Production environment cannot be initialized with VITE_IS_DEMO=true. Failing closed.",
    );
  }

  if (isProd && (!supabaseUrl || !publishableKey)) {
    throw new Error(
      "FATAL: Production Group CRM backend configuration is missing (VITE_SUPABASE_URL / VITE_SB_PUBLISHABLE_KEY). Failing closed.",
    );
  }

  useEffect(() => {
    if (isProd || devBackendMode !== "checking" || !supabaseUrl) return;

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 500);

    fetch(`${supabaseUrl}/auth/v1/health`, {
      method: "GET",
      signal: controller.signal,
    })
      .then((res) => {
        if (!cancelled) {
          setDevBackendMode(res.ok ? "supabase" : "fakerest");
        }
      })
      .catch(() => {
        if (!cancelled) {
          console.warn(
            `Group CRM (Dev): Local Supabase at ${supabaseUrl} is offline. Falling back to local fakerest provider.`,
          );
          setDevBackendMode("fakerest");
        }
      })
      .finally(() => {
        clearTimeout(timer);
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [devBackendMode, supabaseUrl]);

  if (!isProd && devBackendMode === "checking") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground text-sm">
        Connecting to workspace backend...
      </div>
    );
  }

  if (!isProd && devBackendMode === "fakerest") {
    return (
      <CRM
        dataProvider={fakeDataProvider}
        authProvider={fakeAuthProvider}
        store={memoryStore()}
      />
    );
  }

  // Real enterprise Supabase backend with PostgreSQL Row Level Security (RLS)
  return (
    <CRM
      dataProvider={getSupabaseDataProvider()}
      authProvider={getSupabaseAuthProvider()}
    />
  );
};

export default App;
