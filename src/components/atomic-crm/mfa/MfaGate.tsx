import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { useAuthProvider, useGetIdentity, useLogout, useNotify } from "ra-core";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

import { useConfigurationContext } from "../root/ConfigurationContext";
import { MfaCodeForm } from "./MfaCodeForm";
import { MfaEnrollPanel } from "./MfaEnrollPanel";
import { MFA_STATUS_KEY, mfaStep, verifyTotp, type MfaStatus } from "./mfaApi";
import { TRUST_DAYS, trustThisDevice } from "./trustedDevice";

/** Asks for the second sign-in step before the CRM is shown, when needed. */
export function MfaGate({ children }: { children: ReactNode }) {
  const getMfaStatus = useAuthProvider()?.getMfaStatus as
    (() => Promise<MfaStatus>) | undefined;
  if (!getMfaStatus) return <>{children}</>;
  return <MfaCheck getMfaStatus={getMfaStatus}>{children}</MfaCheck>;
}

function MfaCheck({
  getMfaStatus,
  children,
}: {
  getMfaStatus: () => Promise<MfaStatus>;
  children: ReactNode;
}) {
  const { identity } = useGetIdentity();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const { data, error, isPending, refetch } = useQuery({
    queryKey: [MFA_STATUS_KEY, identity?.id],
    queryFn: getMfaStatus,
    enabled: identity?.id != null,
    staleTime: 60_000,
  });
  const [trustDevice, setTrustDevice] = useState(true);
  const done = () =>
    void queryClient.invalidateQueries({ queryKey: [MFA_STATUS_KEY] });

  if (identity?.id == null || isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoaderCircle
          className="size-6 animate-spin text-muted-foreground"
          aria-label="Checking sign-in"
        />
      </div>
    );
  }

  // Fail closed: if the requirement cannot be checked, do not open the CRM.
  if (error) {
    return (
      <MfaScreen title="We could not check your sign-in">
        <p className="text-sm text-muted-foreground">
          Check your connection and try again.
        </p>
        <Button className="w-full" onClick={() => void refetch()}>
          Try again
        </Button>
      </MfaScreen>
    );
  }

  const step = mfaStep(data);
  if (step === "none") return <>{children}</>;

  if (step === "setup") {
    return (
      <MfaScreen title="Turn on two-step login">
        <p className="text-sm text-muted-foreground">
          Your role can manage people and access, so Connect asks for a code
          from your phone as well as your password.
        </p>
        <MfaEnrollPanel onEnrolled={done} />
      </MfaScreen>
    );
  }

  return (
    <MfaScreen title="Enter your authentication code">
      <p className="text-sm text-muted-foreground">
        Open your authenticator app and enter the code for Connect – Goldland
        CRM.
      </p>
      <MfaCodeForm
        id="mfa-verify-code"
        submitLabel="Verify"
        onSubmit={async (code) => {
          await verifyTotp(data.verifiedFactors[0].id, code);
          if (trustDevice) {
            // Signing in still works if remembering fails, but say so: the
            // person would otherwise wonder why the code is asked again.
            await trustThisDevice().catch(() =>
              notify(
                "Signed in, but this device could not be remembered. The code will be asked again next time.",
                { type: "warning" },
              ),
            );
          }
          done();
        }}
      />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={trustDevice}
          onChange={(event) => setTrustDevice(event.target.checked)}
        />
        <span>
          Trust this device for {TRUST_DAYS} days
          <span className="block text-xs text-muted-foreground">
            Skip the code on this browser. Don't tick this on a shared computer.
          </span>
        </span>
      </label>
      <p className="text-xs text-muted-foreground">
        Lost your phone? Ask a company admin to reset your two-step login.
      </p>
    </MfaScreen>
  );
}

function MfaScreen({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const logout = useLogout();
  const {
    darkModeLogo,
    lightModeLogo,
    title: appName,
  } = useConfigurationContext();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-4">
      <img
        className="[.light_&]:hidden h-16 w-auto"
        src={darkModeLogo}
        alt={appName}
      />
      <img
        className="[.dark_&]:hidden h-16 w-auto"
        src={lightModeLogo}
        alt={appName}
      />
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" />
            <h1 className="text-lg font-semibold">{title}</h1>
          </div>
          {children}
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => void logout()}
          >
            Sign out
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
