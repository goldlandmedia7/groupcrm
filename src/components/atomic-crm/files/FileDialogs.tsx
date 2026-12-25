import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModalShell } from "../misc/ModalShell";
import { SaveError } from "../misc/validation/FormField";
import { errorMessage } from "../misc/validation/formErrors";
import type { FolderOption } from "./fileTree";

interface NameDialogProps {
  id: string;
  title: string;
  label: string;
  initialName?: string;
  submitLabel: string;
  maxLength: number;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

/** Asks for a folder or file name (new folder, rename). */
export function NameDialog({
  id,
  title,
  label,
  initialName = "",
  submitLabel,
  maxLength,
  onSubmit,
  onClose,
}: NameDialogProps) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit(trimmed);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause, "Could not save the name."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell id={id} title={title} onClose={onClose} widthClass="max-w-md">
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">{label}</span>
          <Input
            autoFocus
            value={name}
            maxLength={maxLength}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <SaveError message={error} />
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Saving…" : submitLabel}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

interface MoveDialogProps {
  fileName: string;
  options: FolderOption[];
  currentFolderId: number | null;
  onMove: (folderId: number | null) => Promise<void>;
  onClose: () => void;
}

/** Moves a file to another folder of the same drive. */
export function MoveDialog({
  fileName,
  options,
  currentFolderId,
  onMove,
  onClose,
}: MoveDialogProps) {
  const [target, setTarget] = useState(String(currentFolderId ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onMove(target === "" ? null : Number(target));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause, "Could not move the file."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      id="file-move"
      title="Move file"
      description={fileName}
      onClose={onClose}
      widthClass="max-w-md"
    >
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">Move to</span>
          <select
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            {options.map((option) => (
              <option key={option.id ?? "top"} value={option.id ?? ""}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <SaveError message={error} />
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={busy || target === String(currentFolderId ?? "")}
          >
            {busy ? "Moving…" : "Move"}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}
