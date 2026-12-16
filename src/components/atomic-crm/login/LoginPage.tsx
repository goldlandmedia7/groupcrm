import { useState } from "react";
import { useLogin, useNotify } from "ra-core";
import { Link } from "react-router";
import {
  ShieldCheck,
  User,
  Lock,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notification } from "@/components/admin/notification";
import { useConfigurationContext } from "@/components/atomic-crm/root/ConfigurationContext.tsx";
import { loginSchema } from "./loginSchema";

const connectLogo = `${import.meta.env.BASE_URL}logos/connect-crm-platform-light.png`;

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
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [validationErrors, setValidationErrors] = useState<{
    email?: string;
    password?: string;
  }>({});

  const login = useLogin();
  const notify = useNotify();

  const handleLogin = (credentials: { email: string; password: string }) => {
    setLoading(true);
    login(credentials, redirectTo)
      .then(() => {
        setLoading(false);
        notify("Signed in successfully.", { type: "success" });
      })
      .catch((error: unknown) => {
        setLoading(false);
        const msg =
          error instanceof Error
            ? error.message
            : "Invalid credentials. Please try again.";
        notify(msg, { type: "error" });
      });
  };

  const togglePasswordVisibility = () => {
    setShowPassword((prev) => !prev);
  };

  return (
    <div className="min-h-dvh flex w-full bg-background text-foreground">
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

      {/* Right Column: Real-Time Employee Authentication */}
      <div className="flex-1 flex flex-col justify-center items-center p-4 sm:p-6 md:p-10 overflow-y-auto">
        <div className="w-full max-w-md space-y-6">
          <img
            src={connectLogo}
            alt="Connect CRM Platform"
            className="mx-auto h-28 w-28 sm:h-36 sm:w-36 object-contain rounded-lg"
          />
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Employee Sign In
            </h1>
            <p className="text-sm text-muted-foreground">
              Access your assigned projects, daily tasks, leads, and approvals.
            </p>
          </div>

          <div className="w-full bg-card p-4 sm:p-6 rounded-lg border border-border space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = loginSchema.safeParse({
                  email: emailInput,
                  password: passwordInput,
                });
                if (!parsed.success) {
                  setValidationErrors(
                    parsed.error.issues.reduce<{
                      email?: string;
                      password?: string;
                    }>((errors, issue) => {
                      const field = issue.path[0];
                      if (
                        (field === "email" || field === "password") &&
                        !errors[field]
                      ) {
                        errors[field] = issue.message;
                      }
                      return errors;
                    }, {}),
                  );
                  return;
                }
                setValidationErrors({});
                handleLogin(parsed.data);
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="work-email"
                  className="block text-xs font-medium text-foreground mb-1.5"
                >
                  Work Email
                </label>
                <div className="relative">
                  <User className="absolute start-3 top-2.5 w-4 h-4 text-muted-foreground" />
                  <input
                    type="email"
                    id="work-email"
                    value={emailInput}
                    onChange={(e) => {
                      setEmailInput(e.target.value);
                      setValidationErrors((errors) => ({
                        ...errors,
                        email: undefined,
                      }));
                    }}
                    placeholder="name@goldlandcontracting.ae"
                    required
                    autoComplete="email"
                    className="w-full bg-background border border-input focus:border-ring rounded-md ps-9 pe-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors"
                    aria-invalid={Boolean(validationErrors.email)}
                  />
                </div>
                {validationErrors.email && (
                  <p className="mt-1 text-xs text-destructive" role="alert">
                    {validationErrors.email}
                  </p>
                )}
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label
                    htmlFor="password"
                    className="text-xs font-medium text-foreground"
                  >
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
                    id="password"
                    type={showPassword ? "text" : "password"}
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      setValidationErrors((errors) => ({
                        ...errors,
                        password: undefined,
                      }));
                    }}
                    placeholder="Enter your password"
                    required
                    autoComplete="current-password"
                    className="w-full bg-background border border-input focus:border-ring rounded-md ps-9 pe-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors"
                    aria-invalid={Boolean(validationErrors.password)}
                  />
                  {showPassword ? (
                    <button
                      type="button"
                      onClick={togglePasswordVisibility}
                      className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                      aria-label="Hide password"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={togglePasswordVisibility}
                      className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                      aria-label="Show password"
                    >
                      <EyeOff className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {validationErrors.password && (
                  <p className="mt-1 text-xs text-destructive" role="alert">
                    {validationErrors.password}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full min-h-11 cursor-pointer"
              >
                {loading ? "Authenticating..." : "Sign In to Workspace"}
              </Button>
            </form>
          </div>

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
