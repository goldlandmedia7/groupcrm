import { LoaderCircle, Smartphone } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

import { FieldMessage } from "../access/OffboardDialog";
import { errorMessage } from "../access/errorMessage";
import { MfaCodeForm } from "./MfaCodeForm";
import { enrollTotp, verifyTotp, type TotpEnrollment } from "./mfaApi";

/**
 * Adds an authenticator app: shows a QR code (and the key for manual entry),
 * then confirms with the first code. Setup starts on a click, never on mount,
 * so a re-render cannot create a second pending authenticator.
 */
export function MfaEnrollPanel({ onEnrolled }: { onEnrolled: () => void }) {
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [isStarting, setStarting] = useState(false);
  const [error, setError] = useState("");

  const start = async () => {
    setStarting(true);
    setError("");
    try {
      setEnrollment(await enrollTotp());
    } catch (cause) {
      setError(errorMessage(cause, "Could not start setup. Try again."));
    } finally {
      setStarting(false);
    }
  };

  if (!enrollment) {
    return (
      <div className="space-y-2">
        <Button
          type="button"
          onClick={() => void start()}
          disabled={isStarting}
        >
          {isStarting ? (
            <LoaderCircle className="mr-2 size-4 animate-spin" />
          ) : (
            <Smartphone className="mr-2 size-4" />
          )}
          Set up authenticator app
        </Button>
        <FieldMessage id="mfa-enroll-error" message={error} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          Open an authenticator app (Google Authenticator, Microsoft
          Authenticator, 1Password or similar).
        </li>
        <li>Scan this QR code, or type the key below.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <img
        src={enrollment.qrCode}
        alt="QR code to add Connect – Goldland CRM to your authenticator app"
        className="mx-auto size-44 rounded-md bg-white p-2"
      />
      <p className="break-all text-center font-mono text-xs">
        {enrollment.secret}
      </p>
      <MfaCodeForm
        id="mfa-enroll-code"
        submitLabel="Confirm and turn on"
        onSubmit={async (code) => {
          await verifyTotp(enrollment.factorId, code);
          onEnrolled();
        }}
      />
    </div>
  );
}
