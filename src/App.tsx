import { CRM } from "@/components/atomic-crm/root/CRM";
import {
  getAuthProvider as getSupabaseAuthProvider,
  getDataProvider as getSupabaseDataProvider,
} from "@/components/atomic-crm/providers/supabase";

const isDemo = import.meta.env.VITE_IS_DEMO === "true";
const isProd = import.meta.env.PROD;

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SB_PUBLISHABLE_KEY;

const isLocalSupabaseUrl =
    typeof supabaseUrl === "string" &&
    (supabaseUrl.includes("127.0.0.1") || supabaseUrl.includes("localhost"));

const devBackendMode = isProd
  ? "supabase"
  : isDemo
    ? "checking"
    : isLocalSupabaseUrl
      ? "checking"
      : "supabase";

const App = () => {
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

  // In production, skip the async health check — just use Supabase directly.
  // Fail-fast: if config is present, assume Supabase is available.
  if (isProd) {
    return (
      <CRM
        dataProvider={getSupabaseDataProvider()}
        authProvider={getSupabaseAuthProvider()}
      />
    );
  }

  if (!isProd && devBackendMode === "checking") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground text-sm">
        Connecting to workspace backend...
      </div>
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