import { useState } from "react";
import { useDelete, useNotify, useRedirect, useUpdate } from "ra-core";
import { Button } from "@/components/ui/button";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import type { Project } from "../types";
import { HoldToConfirmButton } from "../misc/HoldToConfirmButton";
import { ModalShell } from "../misc/ModalShell";
import { SaveError } from "../misc/validation/FormField";
import { errorMessage } from "../misc/validation/formErrors";

interface DeleteProjectDialogProps {
  project: Project;
  onClose: () => void;
  onCancelled: () => void;
}

/** The server refuses to delete a project that has invoices or quotations. */
const isLinkedRecordsError = (message: string): boolean =>
  message.includes("Mark it as cancelled");

/**
 * Delete a project for good. When invoices or quotations are linked the
 * server refuses; the dialog then offers to mark it cancelled instead,
 * which keeps the history.
 */
export function DeleteProjectDialog({
  project,
  onClose,
  onCancelled,
}: DeleteProjectDialogProps) {
  const notify = useNotify();
  const redirect = useRedirect();
  const [deleteOne] = useDelete<Project>();
  const [update] = useUpdate<Project>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const blocked = isLinkedRecordsError(error);

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await deleteOne(
        "projects",
        { id: project.id, previousData: project },
        { mutationMode: "pessimistic", returnPromise: true },
      );
      broadcastCrmMutation("projects");
      notify(`Project ${project.reference_no ?? project.name} deleted`, {
        type: "success",
      });
      redirect("/projects");
    } catch (cause) {
      setError(errorMessage(cause, "Could not delete the project."));
    } finally {
      setBusy(false);
    }
  };

  const markCancelled = async () => {
    setBusy(true);
    setError("");
    try {
      await update(
        "projects",
        {
          id: project.id,
          data: { status: "cancelled" },
          previousData: project,
        },
        { mutationMode: "pessimistic", returnPromise: true },
      );
      broadcastCrmMutation("projects");
      notify("Project marked as cancelled", { type: "success" });
      onCancelled();
      onClose();
    } catch (cause) {
      setError(errorMessage(cause, "Could not mark the project cancelled."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell id="project-delete" title="Delete project?" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <p>
          <span className="font-semibold">{project.name}</span>
          {project.reference_no ? ` (${project.reference_no})` : ""} will be
          deleted for everyone, with its milestones, daily log, documents and
          team list. Its tasks, chats and meetings are kept but no longer linked
          to it. This cannot be undone.
        </p>
        {blocked ? (
          <p
            role="alert"
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs"
          >
            {error} Cancelling keeps the project and its money records, and
            shows it as cancelled.
          </p>
        ) : (
          <SaveError message={error} />
        )}
        <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Keep project
          </Button>
          {project.status !== "cancelled" && (
            <Button
              type="button"
              variant={blocked ? "default" : "outline"}
              size="sm"
              disabled={busy}
              onClick={() => void markCancelled()}
            >
              Mark as cancelled
            </Button>
          )}
          {!blocked && (
            <HoldToConfirmButton
              disabled={busy}
              onConfirm={() => void remove()}
            >
              {busy ? "Deleting…" : "Hold to delete project"}
            </HoldToConfirmButton>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
