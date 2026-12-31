import { UpdatePrompt } from "@/components/atomic-crm/layout/UpdatePrompt";
import { CRM } from "@/components/atomic-crm/root/CRM";
import {
  getAuthProvider as getSupabaseAuthProvider,
  getDataProvider as getSupabaseDataProvider,
} from "@/components/atomic-crm/providers/supabase";

const isDemo = import.meta.env.VITE_IS_DEMO === "true";
const isProd = import.meta.env.PROD;

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SB_PUBLISHABLE_KEY;

const App = () => {
  // Fail-closed security rule: Production must NEVER run in demo mode
  if (isProd && isDemo) {
    throw new Error(
      "SECURITY_ERROR: Production environment cannot be initialized with VITE_IS_DEMO=true. Failing closed.",
    );
  }

  if (!supabaseUrl || !publishableKey) {
    if (isProd) {
      throw new Error(
        "FATAL: Production Group CRM backend configuration is missing (VITE_SUPABASE_URL / VITE_SB_PUBLISHABLE_KEY). Failing closed.",
      );
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-6">
        <div className="max-w-md w-full rounded-lg border border-border bg-card p-6 space-y-2 text-center">
          <h1 className="text-lg font-semibold">
            Supabase Configuration Missing
          </h1>
          <p className="text-xs text-muted-foreground">
            Set <code>VITE_SUPABASE_URL</code> and{" "}
            <code>VITE_SB_PUBLISHABLE_KEY</code> in{" "}
            <code>.env.development.local</code> and restart{" "}
            <code>npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }

  // Always use the Supabase backend (real or local). Demo mode is served by its
  // own entry (demo/main.tsx), so it never reaches this component.
  return (
    <>
      <CRM
        dataProvider={getSupabaseDataProvider()}
        authProvider={getSupabaseAuthProvider()}
      />
      <UpdatePrompt />
    </>
  );
};

export default App;
