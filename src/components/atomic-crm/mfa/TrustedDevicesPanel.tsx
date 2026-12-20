import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";

import { errorMessage } from "../access/errorMessage";
import { MFA_STATUS_KEY } from "./mfaApi";
import {
  TRUST_DAYS,
  forgetTrustedDevices,
  listTrustedDevices,
} from "./trustedDevice";

const TRUSTED_DEVICES_KEY = "mfa-trusted-devices";

/** Browsers that skip the code, and a way to forget them all. */
export function TrustedDevicesPanel() {
  const queryClient = useQueryClient();
  const { data: devices = [] } = useQuery({
    queryKey: [TRUSTED_DEVICES_KEY],
    queryFn: listTrustedDevices,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const forgetAll = async () => {
    setBusy(true);
    setError("");
    try {
      await forgetTrustedDevices();
      await queryClient.invalidateQueries({ queryKey: [TRUSTED_DEVICES_KEY] });
      await queryClient.invalidateQueries({ queryKey: [MFA_STATUS_KEY] });
    } catch (cause) {
      setError(errorMessage(cause, "Could not forget your devices."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Trusted devices" className="space-y-2">
      <h3 className="text-sm font-medium">Trusted devices</h3>
      {devices.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          None. When you enter a code you can trust that browser for{" "}
          {TRUST_DAYS} days.
        </p>
      ) : (
        <>
          <ul className="space-y-1 text-sm">
            {devices.map((device) => (
              <li key={device.id} className="rounded-md border p-2">
                <span className="block">{device.label}</span>
                <span className="block text-xs text-muted-foreground">
                  Trusted until{" "}
                  {new Date(device.expires_at).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void forgetAll()}
          >
            Forget all devices
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
