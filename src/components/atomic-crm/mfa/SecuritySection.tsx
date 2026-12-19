import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useAuthProvider, useGetIdentity } from "ra-core";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

import { FieldMessage } from "../access/OffboardDialog";
import { errorMessage } from "../access/errorMessage";
import { MfaEnrollPanel } from "./MfaEnrollPanel";
import { TrustedDevicesPanel } from "./TrustedDevicesPanel";
import { MFA_STATUS_KEY, removeFactor, type MfaStatus } from "./mfaApi";

/** Profile card: see, add or remove your own authenticator app. */
export function SecuritySection() {
  const getMfaStatus = useAuthProvider()?.getMfaStatus as
    (() => Promise<MfaStatus>) | undefined;
  return getMfaStatus ? <SecurityCard getMfaStatus={getMfaStatus} /> : null;
}

function SecurityCard({
  getMfaStatus,
}: {
  getMfaStatus: () => Promise<MfaStatus>;
}) {
  const { identity } = useGetIdentity();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: [MFA_STATUS_KEY, identity?.id],
    queryFn: getMfaStatus,
    enabled: identity?.id != null,
    staleTime: 60_000,
  });
  const [isAdding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const [error, setError] = useState("");

  if (!data) return null;
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: [MFA_STATUS_KEY] });
  // Someone whose role requires two-step login keeps at least one app.
  const canRemove = !data.requiresMfa || data.verifiedFactors.length > 1;

  const remove = async (factorId: string) => {
    setRemovingId(factorId);
    setError("");
    try {
      await removeFactor(factorId);
      await refresh();
    } catch (cause) {
      // On a trusted browser the session never entered a code, and Supabase
      // needs a fresh one before an authenticator can be removed.
      setError(
        data.currentLevel !== "aal2"
          ? 'For safety, removing an authenticator needs a fresh code. Choose "Forget all devices", sign out and sign in again, then remove it.'
          : errorMessage(cause, "Could not remove the authenticator."),
      );
    } finally {
      setRemovingId("");
    }
  };

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-muted-foreground" />
          <h2 className="text-xl font-semibold text-muted-foreground">
            Two-step login
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">
          {data.verifiedFactors.length
            ? "On. Signing in asks for a code from your authenticator app."
            : data.requiresMfa
              ? "Required for your role."
              : "Off. Add an authenticator app for extra protection."}
        </p>
        {data.verifiedFactors.map((factor) => (
          <div
            key={factor.id}
            className="flex items-center justify-between gap-2 rounded-md border p-3 text-sm"
          >
            <span>
              {factor.friendly_name || "Authenticator app"}
              <span className="block text-xs text-muted-foreground">
                Added {new Date(factor.created_at).toLocaleDateString()}
              </span>
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              disabled={!canRemove || removingId === factor.id}
              title={
                canRemove
                  ? undefined
                  : "Your role requires two-step login. Add another app first."
              }
              onClick={() => void remove(factor.id)}
            >
              Remove
            </Button>
          </div>
        ))}
        <FieldMessage id="mfa-security-error" message={error} />
        {data.verifiedFactors.length > 0 && <TrustedDevicesPanel />}
        {isAdding ? (
          <MfaEnrollPanel
            onEnrolled={() => {
              setAdding(false);
              void refresh();
            }}
          />
        ) : (
          <Button variant="outline" onClick={() => setAdding(true)}>
            {data.verifiedFactors.length
              ? "Add another authenticator"
              : "Turn on two-step login"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
