import { useEffect, useState } from "react";
import { useLogin, useNotify } from "ra-core";
import { Link } from "react-router";
import {
  ShieldCheck,
  User,
  Lock,
  ChevronRight,
  CheckCircle2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notification } from "@/components/admin/notification";
import { useConfigurationContext } from "@/components/atomic-crm/root/ConfigurationContext.tsx";
import type { Sale } from "../types";

// 1-Click Demo Login is strictly disabled in production builds
const isDemoOrDev = !import.meta.env.PROD;

const TENANT_CODES: Record<string, string> = {
  goldland: "GL",
  abbadi: "AT",
  casavera: "CV",
};

const OPERATING_ENTITIES = [
  {
    code: "GL",
    name: "Goldland Contracting LLC",
    summary:
      "Dubai authority approvals (DDA/DM/DCD), architectural design & fit-out permitting.",
  },
  {
    code: "AT",
    name: "Abbadi Tech Technical Services LLC",
    summary:
      "Electrical, plumbing, MEP load upgrades & technical contracting operations.",
  },
  {
    code: "CV",
    name: "Casavera Interiors LLC",
    summary:
      "Luxury interior fit-out, bespoke joinery, BOQ & turnkey project delivery.",
  },
];

export const LoginPage = (props: { redirectTo?: string }) => {
  const { title, darkModeLogo, lightModeLogo } = useConfigurationContext();
  const { redirectTo = "/" } = props;
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"persona" | "credentials">(
    isDemoOrDev ? "persona" : "credentials",
  );
  const [teamMembers, setTeamMembers] = useState<Sale[]>([]);
  const [emailInput, setEmailInput] = useState(
    isDemoOrDev ? "navas@groupcrm.ae" : "",
  );
  const [passwordInput, setPasswordInput] = useState(isDemoOrDev ? "demo" : "");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");

  const login = useLogin();
  const notify = useNotify();

  // Lazy-load demo personas only in non-production environments so directory data stays out of prod bundles
  useEffect(() => {
    if (!isDemoOrDev) return;
    let active = true;
    import("../providers/fakerest/dataGenerator/sales")
      .then((mod) => {
        if (active) setTeamMembers(mod.TEAM_MEMBERS);
      })
      .catch(() => {
        // Ignore if demo generator is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = (credentials: {
    email?: string;
    username?: string;
    password?: string;
  }) => {
    setLoading(true);
    login(credentials, redirectTo)
      .then(() => {
        setLoading(false);
        notify("Signed in successfully.", { type: "success" });
      })
      .catch((error: any) => {
        setLoading(false);
        const msg = error?.message || "Invalid credentials. Please try again.";
        notify(msg, { type: "error" });
      });
  };

  const handleQuickLogin = (user: Sale) => {
    if (!isDemoOrDev) return;
    handleLogin({ email: user.email, password: "demo" });
  };

  const filteredMembers = teamMembers.filter((m) => {
    if (m.disabled) return false;
    if (departmentFilter === "all") return true;
    if (departmentFilter === "exec")
      return m.administrator || m.id === 0 || m.id === 1 || m.id === 3;
    if (departmentFilter === "ops")
      return (
        m.department?.includes("Site") ||
        m.department?.includes("MEP") ||
        m.department?.includes("Permitting")
      );
    if (departmentFilter === "design")
      return (
        m.department?.includes("Design") || m.department?.includes("Fit-out")
      );
    if (departmentFilter === "sales")
      return (
        m.department?.includes("Sales") ||
        m.department?.includes("Finance") ||
        m.department?.includes("Marketing")
      );
    return true;
  });

  const getCompanyBadges = (tenantIds?: string[]) => {
    if (!tenantIds || tenantIds.length === 3) {
      return (
        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border shrink-0">
          All Entities
        </span>
      );
    }
    return (
      <div className="flex gap-1 shrink-0">
        {tenantIds.map((tid) => {
          const code = TENANT_CODES[tid];
          if (!code) return null;
          return (
            <span
              key={tid}
              className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-foreground border border-border"
            >
              {code}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex w-full bg-background text-foreground">
      {/* Left Column: Operating Entities Overview (Consistent CRM Theme) */}
      <div className="relative hidden lg:flex lg:w-5/12 flex-col justify-between p-10 bg-secondary border-e border-border">
        <div>
          <div className="flex items-center gap-2.5">
            <img
              className="[.light_&]:hidden h-7 w-auto shrink-0"
              src={darkModeLogo}
              alt={title}
            />
            <img
              className="[.dark_&]:hidden h-7 w-auto shrink-0"
              src={lightModeLogo}
              alt={title}
            />
            <div>
              <h2 className="text-lg font-bold tracking-tight text-secondary-foreground">
                {title}
              </h2>
              <p className="text-xs text-muted-foreground">
                Shared Operations &amp; Project Delivery Platform
              </p>
            </div>
          </div>

          <div className="mt-10 space-y-5">
            <p className="text-sm text-muted-foreground leading-relaxed">
              Unified workspace connecting customer enquiries, authority
              approvals, engineering services, and interior delivery across 3
              UAE operating companies.
            </p>

            <div className="space-y-3 pt-1">
              {OPERATING_ENTITIES.map((entity) => (
                <div
                  key={entity.code}
                  className="p-4 rounded-lg bg-card border border-border"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-card-foreground">
                      {entity.name}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                      {entity.code}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {entity.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-primary" />
            Postgres RLS &amp; Multi-Tenant Isolated
          </span>
          <span>Asia/Dubai (UTC+4)</span>
        </div>
      </div>

      {/* Right Column: Authentication */}
      <div className="flex-1 flex flex-col justify-center items-center p-6 md:p-10 overflow-y-auto">
        <div className="w-full max-w-2xl space-y-6">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Employee Sign In
            </h1>
            <p className="text-sm text-muted-foreground">
              Access your assigned projects, daily tasks, leads, and approvals.
            </p>
          </div>

          {/* Mode Switcher Tabs: Only shown in Demo / Local Dev mode */}
          {isDemoOrDev && (
            <div className="flex p-1 bg-muted border border-border rounded-lg max-w-md mx-auto">
              <button
                type="button"
                onClick={() => setActiveTab("persona")}
                className={`flex-1 flex items-center justify-center gap-2 min-h-11 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === "persona"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                1-Click Demo Login
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("credentials")}
                className={`flex-1 flex items-center justify-center gap-2 min-h-11 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === "credentials"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                Email &amp; Password
              </button>
            </div>
          )}

          {/* TAB 1: 1-Click Employee Persona Login (Demo / Dev Only) */}
          {isDemoOrDev && activeTab === "persona" && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5 justify-center">
                {[
                  { id: "all", label: `All Staff (${teamMembers.length})` },
                  { id: "exec", label: "Leadership" },
                  { id: "ops", label: "Operations & MEP" },
                  { id: "design", label: "Architecture & Design" },
                  { id: "sales", label: "Sales & Finance" },
                ].map((dept) => (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => setDepartmentFilter(dept.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                      departmentFilter === dept.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {dept.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[460px] overflow-y-auto pe-1">
                {filteredMembers.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickLogin(member)}
                    className="flex items-start gap-3 p-3 rounded-lg bg-card hover:bg-accent/50 border border-border text-start transition-colors cursor-pointer group"
                  >
                    <img
                      src={member.avatar?.src}
                      alt={member.first_name}
                      className="w-10 h-10 rounded-full object-cover border border-border shrink-0 mt-0.5"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-card-foreground truncate">
                          {member.first_name} {member.last_name}
                        </span>
                        {getCompanyBadges(member.tenant_ids)}
                      </div>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">
                        {member.job_title || member.role_name}
                      </p>
                      <p className="text-[11px] text-muted-foreground/80 truncate mt-0.5">
                        {member.email}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground shrink-0 mt-3" />
                  </button>
                ))}
              </div>

              <p className="text-center text-xs text-muted-foreground">
                Demo / QA mode: select an employee account to test role-based
                module access and tenant isolation. Excluded from production
                builds.
              </p>
            </div>
          )}

          {/* TAB 2: Standard Credentials Form */}
          {(!isDemoOrDev || activeTab === "credentials") && (
            <div className="max-w-md mx-auto w-full bg-card p-6 rounded-lg border border-border space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleLogin({ email: emailInput, password: passwordInput });
                }}
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    Work Email
                  </label>
                  <div className="relative">
                    <User className="absolute start-3 top-2.5 w-4 h-4 text-muted-foreground" />
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="name@groupcrm.ae"
                      required
                      autoComplete="email"
                      className="w-full bg-background border border-input focus:border-ring rounded-md ps-9 pe-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Password
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-xs text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="absolute start-3 top-2.5 w-4 h-4 text-muted-foreground" />
                    <input
                      type="password"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Enter your password"
                      required
                      autoComplete="current-password"
                      className="w-full bg-background border border-input focus:border-ring rounded-md ps-9 pe-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-11 cursor-pointer"
                >
                  {loading ? "Authenticating..." : "Sign In to Workspace"}
                </Button>
              </form>

              {isDemoOrDev && (
                <div className="pt-3 border-t border-border">
                  <span className="text-xs text-muted-foreground block mb-2 font-medium">
                    Demo Quick Fill (Dev Only):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: "Navas (MD)", email: "navas@groupcrm.ae" },
                      { label: "Zaki (IT)", email: "zaki@groupcrm.ae" },
                      {
                        label: "Asma (CV)",
                        email: "asma@casaverainteriors.com",
                      },
                      {
                        label: "Rabeeh (Finance)",
                        email: "rabeeh@groupcrm.ae",
                      },
                    ].map((preset) => (
                      <button
                        key={preset.email}
                        type="button"
                        onClick={() => {
                          setEmailInput(preset.email);
                          setPasswordInput("demo");
                        }}
                        className="text-[11px] px-2 py-1 rounded bg-muted border border-border text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Footer Security Badges */}
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-primary" />
              Role-Based Access
            </span>
            <span>·</span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
              Invite-Only Directory
            </span>
          </div>
        </div>
      </div>
      <Notification />
    </div>
  );
};
