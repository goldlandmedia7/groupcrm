import { useEffect, useState, type FormEvent } from "react";
import { Label } from "@/components/ui/label";
import { Modal, ModalActions } from "./AccessModal";
import type { UserRow } from "./accessApi";
import {
  getOffboardingPreview,
  offboardUser,
  type OffboardingCounts,
} from "./lifecycleApi";
import { offboardSchema } from "./lifecycleSchemas";
import { errorMessage } from "./errorMessage";
import { handoverCandidates } from "./handoverCandidates";

const COUNT_LABELS: Array<[keyof OffboardingCounts, string]> = [
  ["leads", "open leads"],
  ["deals", "open deals"],
  ["contacts", "contacts"],
  ["organizations", "client organisations"],
  ["tasks", "open tasks"],
  ["recurring_tasks", "recurring tasks"],
  ["projects", "projects"],
  ["direct_reports", "direct reports"],
  ["departments", "departments they head"],
];

type Errors = Partial<Record<"handoverTo" | "reason" | "confirmName", string>>;

export function OffboardDialog({
  user,
  users,
  onClose,
  onDone,
}: {
  user: UserRow;
  users: UserRow[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const fullName = `${user.first_name} ${user.last_name}`.trim();
  const candidates = handoverCandidates(user, users);
  const [handoverTo, setHandoverTo] = useState("");
  const [reason, setReason] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const [preview, setPreview] = useState<OffboardingCounts | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getOffboardingPreview(user.user_id)
      .then((counts) => !cancelled && setPreview(counts))
      .catch(
        (cause) =>
          !cancelled &&
          setError(errorMessage(cause, "Could not load their open work.")),
      );
    return () => {
      cancelled = true;
    };
  }, [user.user_id]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = offboardSchema(fullName).safeParse({
      handoverTo,
      reason,
      confirmName,
    });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Errors;
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setError("");
    setBusy(true);
    try {
      await offboardUser({
        userId: user.user_id,
        handoverTo: parsed.data.handoverTo,
        reason: parsed.data.reason,
      });
      const handover = candidates.find((c) => c.user_id === handoverTo);
      onDone(
        `${fullName} was offboarded. Their open work now belongs to ${handover?.first_name ?? "the handover person"}.`,
      );
    } catch (cause) {
      setError(errorMessage(cause, "Could not offboard this person."));
    } finally {
      setBusy(false);
    }
  };

  const movable = preview
    ? COUNT_LABELS.filter(([key]) => Number(preview[key] ?? 0) > 0)
    : [];

  return (
    <Modal title={`Offboard ${fullName}`} close={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Their account is deactivated, every device is signed out, their
          company access ends and their open work moves to the person you
          choose. This cannot be undone from here.
        </p>
        <section
          aria-label="Work to hand over"
          className="rounded-md border p-3 text-sm"
        >
          {preview === null ? (
            <p className="text-muted-foreground">Checking their open work…</p>
          ) : movable.length ? (
            <ul className="grid gap-1 sm:grid-cols-2">
              {movable.map(([key, label]) => (
                <li key={key}>
                  <strong>{preview[key]}</strong> {label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">No open work to hand over.</p>
          )}
        </section>
        <div>
          <Label htmlFor="offboard-handover">Hand work over to *</Label>
          <select
            id="offboard-handover"
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={handoverTo}
            aria-invalid={errors.handoverTo ? true : undefined}
            aria-describedby={
              errors.handoverTo ? "offboard-handover-error" : undefined
            }
            onChange={(event) => setHandoverTo(event.target.value)}
          >
            <option value="">Choose a colleague</option>
            {candidates.map((candidate) => (
              <option key={candidate.user_id} value={candidate.user_id}>
                {candidate.first_name} {candidate.last_name}
              </option>
            ))}
          </select>
          {!candidates.length && (
            <p className="mt-1 text-xs text-muted-foreground">
              Nobody active works in all of their companies. Give someone access
              to those companies first.
            </p>
          )}
          <FieldMessage
            id="offboard-handover-error"
            message={errors.handoverTo}
          />
        </div>
        <div>
          <Label htmlFor="offboard-reason">Reason *</Label>
          <textarea
            id="offboard-reason"
            className="mt-1 min-h-20 w-full rounded-md border bg-background p-3 text-sm"
            maxLength={500}
            value={reason}
            aria-invalid={errors.reason ? true : undefined}
            aria-describedby={
              errors.reason ? "offboard-reason-error" : undefined
            }
            onChange={(event) => setReason(event.target.value)}
          />
          <FieldMessage id="offboard-reason-error" message={errors.reason} />
        </div>
        <div>
          <Label htmlFor="offboard-confirm">
            Type <strong>{fullName}</strong> to confirm *
          </Label>
          <input
            id="offboard-confirm"
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            autoComplete="off"
            value={confirmName}
            aria-invalid={errors.confirmName ? true : undefined}
            aria-describedby={
              errors.confirmName ? "offboard-confirm-error" : undefined
            }
            onChange={(event) => setConfirmName(event.target.value)}
          />
          <FieldMessage
            id="offboard-confirm-error"
            message={errors.confirmName}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions onClose={onClose} busy={busy} submitLabel="Offboard" />
      </form>
    </Modal>
  );
}

export function FieldMessage({
  id,
  message,
}: {
  id: string;
  message?: string;
}) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs text-destructive">
      {message}
    </p>
  );
}
