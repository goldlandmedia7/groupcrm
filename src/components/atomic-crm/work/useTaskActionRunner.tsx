import { useState, type ReactNode } from "react";
import { useNotify } from "ra-core";
import { ReasonDialog } from "./ReasonDialog";
import { toStatusChange, type ActionSpec } from "./taskActions";
import { useChangeTaskStatus } from "./useWorkData";
import type { WorkTask } from "./workTypes";

const SUCCESS: Partial<Record<ActionSpec["action"], string>> = {
  approve: "Task approved",
  send_back: "Sent back with your comment",
  hold: "Task put on hold",
  cancel: "Task cancelled",
};

/**
 * Runs a workflow step on a task, asking first for the reason the step needs.
 * Returns the runner and the dialog to render.
 */
export function useTaskActionRunner(): {
  run: (task: WorkTask, spec: ActionSpec) => void;
  dialog: ReactNode;
  isPending: boolean;
} {
  const notify = useNotify();
  const mutation = useChangeTaskStatus();
  const [pending, setPending] = useState<{
    task: WorkTask;
    spec: ActionSpec;
  } | null>(null);

  const send = (task: WorkTask, spec: ActionSpec, text?: string) => {
    mutation.mutate(
      { task, change: toStatusChange(spec.action, text) },
      {
        onSuccess: (saved) => {
          if (saved.status === "awaiting_review" && spec.action === "done") {
            notify("Sent for review", { type: "success" });
          } else if (SUCCESS[spec.action]) {
            notify(SUCCESS[spec.action]!, { type: "success" });
          }
        },
        onError: (error) =>
          notify(error instanceof Error ? error.message : "Update failed", {
            type: "error",
          }),
      },
    );
  };

  const run = (task: WorkTask, spec: ActionSpec) => {
    if (spec.needs) setPending({ task, spec });
    else send(task, spec);
  };

  const dialog = pending?.spec.needs ? (
    <ReasonDialog
      title={pending.spec.needs.title}
      label={pending.spec.needs.label}
      placeholder={pending.spec.needs.placeholder}
      submitLabel={pending.spec.label}
      onClose={() => setPending(null)}
      onSubmit={(text) => {
        send(pending.task, pending.spec, text);
        setPending(null);
      }}
    />
  ) : null;

  return { run, dialog, isPending: mutation.isPending };
}
