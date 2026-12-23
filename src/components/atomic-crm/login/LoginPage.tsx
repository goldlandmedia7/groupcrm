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
import { loginSchema } from "./loginSchema";
import { AppLogo } from "../brand/AppLogo";
import { LoginHero } from "./LoginHero";
import "./login.css";

export const LoginPage = (props: { redirectTo?: string }) => {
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
      <LoginHero />

      <main className="login-panel flex-1 flex flex-col justify-center items-center px-4 py-10 sm:px-8 overflow-y-auto">
        <div className="login-form-in w-full max-w-[26rem] space-y-7">
          <div className="lg:hidden flex justify-center">
            <AppLogo
              size="lg"
              stacked
              tagline="Goldland CRM"
              imageClassName="mx-auto h-24 w-24 object-contain rounded-lg"
            />
          </div>
          <div className="space-y-4 text-center lg:text-start">
            <div className="hidden lg:block">
              <AppLogo
                size="lg"
                monogramOnly
                decorative
                imageClassName="h-14 w-auto object-contain"
              />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-3xl font-bold tracking-tight text-foreground">
                Sign in to your workspace
              </h1>
              <p className="text-sm text-muted-foreground">
                Your projects, tasks, leads and approvals are waiting.
              </p>
            </div>
          </div>

          <div className="login-card w-full bg-card p-5 sm:p-7 rounded-2xl border border-border space-y-4">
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
              className="space-y-5"
            >
              <div>
                <label
                  htmlFor="work-email"
                  className="block text-xs font-medium text-foreground mb-1.5"
                >
                  Work Email
                </label>
                <div className="relative">
                  <User className="absolute start-3 top-3 w-4 h-4 text-muted-foreground" />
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
                    className="login-input w-full bg-background border border-input rounded-lg ps-9 pe-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors"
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
                  <Lock className="absolute start-3 top-3 w-4 h-4 text-muted-foreground" />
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
                    className="login-input w-full bg-background border border-input rounded-lg ps-9 pe-10 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors"
                    aria-invalid={Boolean(validationErrors.password)}
                  />
                  {showPassword ? (
                    <button
                      type="button"
                      onClick={togglePasswordVisibility}
                      className="absolute end-3 top-3 text-muted-foreground hover:text-foreground"
                      aria-label="Hide password"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={togglePasswordVisibility}
                      className="absolute end-3 top-3 text-muted-foreground hover:text-foreground"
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
                className="login-submit w-full min-h-12 rounded-lg text-sm font-semibold cursor-pointer"
              >
                {loading ? "Authenticating..." : "Sign In to Workspace"}
              </Button>
            </form>
          </div>

          {/* Footer Security Badges */}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4 text-xs text-muted-foreground">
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
      </main>
      <Notification />
    </div>
  );
};
