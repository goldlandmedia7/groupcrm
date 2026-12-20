import { LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { FieldMessage } from "../access/OffboardDialog";
import { errorMessage } from "../access/errorMessage";
import { totpCodeSchema } from "./mfaApi";

interface MfaCodeFormProps {
  id: string;
  submitLabel: string;
  /** Receives a validated 6-digit code; a thrown error is shown under the field. */
  onSubmit: (code: string) => Promise<void>;
}

/** The 6-digit code field shared by setup, sign-in and adding a new phone. */
export function MfaCodeForm({ id, submitLabel, onSubmit }: MfaCodeFormProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setSubmitting] = useState(false);
  const errorId = `${id}-error`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    const parsed = totpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter the 6-digit code.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await onSubmit(parsed.data);
    } catch (cause) {
      setError(
        errorMessage(cause, "That code did not work. Try the newest one."),
      );
      setCode("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={submit} noValidate>
      <div>
        <Label htmlFor={id}>Authentication code</Label>
        <Input
          id={id}
          className="mt-1 font-mono tracking-widest"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          placeholder="123456"
          value={code}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setCode(event.target.value)}
        />
        <FieldMessage id={errorId} message={error} />
      </div>
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting && <LoaderCircle className="mr-2 size-4 animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  );
}
