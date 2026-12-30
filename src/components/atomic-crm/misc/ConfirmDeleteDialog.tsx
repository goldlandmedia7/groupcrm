import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { HoldToConfirmButton } from "./HoldToConfirmButton";
import { ModalShell } from "./ModalShell";
import { SaveError } from "./validation/FormField";
import { errorMessage } from "./validation/formErrors";

export interface DeleteFallback {
  /** Button shown instead of Delete when the server refuses, e.g. "Mark as rejected". */
  label: string;
  /** Whether the server's refusal is one this fallback answers. */
  appliesTo: (message: string) => boolean;
  /** What the fallback does; it should explain itself in `hint`. */
  run: () => Promise<void>;
  hint: string;
}

interface ConfirmDeleteDialogProps {
  id: string;
  title: string;
  /** What is lost; say plainly that it cannot be undone. */
  description: ReactNode;
  deleteLabel: string;
  keepLabel: string;
  onDelete: () => Promise<void>;
  onClose: () => void;
  fallback?: DeleteFallback;
}

/**
 * Asks before deleting a record for good, and shows the server's reason when
 * it refuses (for example, a quotation that has been invoiced). Who may
 * delete, and what may be deleted, is decided by the database.
 */
export function ConfirmDeleteDialog({
  id,
  title,
  description,
  deleteLabel,
  keepLabel,
  onDelete,
  onClose,
  fallback,
}: ConfirmDeleteDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const offerFallback = fallback && error !== "" && fallback.appliesTo(error);

  const run = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError("");
    try {
      await action();
      onClose();
    } catch (cause) {
      setError(errorMessage(cause, failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell id={id} title={title} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div>{description}</div>
        {offerFallback ? (
          <p
            role="alert"
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs"
          >
            {error} {fallback.hint}
          </p>
        ) : (
          <SaveError message={error} />
        )}
        <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {keepLabel}
          </Button>
          {offerFallback ? (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() =>
                void run(
                  fallback.run,
                  `Could not ${fallback.label.toLowerCase()}.`,
                )
              }
            >
              {fallback.label}
            </Button>
          ) : (
            <HoldToConfirmButton
              disabled={busy}
              onConfirm={() => void run(onDelete, "Could not delete it.")}
            >
              {busy ? "Deleting…" : deleteLabel}
            </HoldToConfirmButton>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
