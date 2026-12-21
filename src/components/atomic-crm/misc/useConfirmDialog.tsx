import { useCallback, useState, type ReactNode } from "react";

import { Confirm } from "@/components/admin/confirm";

export interface ConfirmOptions {
  title: string;
  /** What will happen, in plain words. */
  body: string;
  /** Names the action, e.g. "Suspend account". Never just "OK". */
  confirmLabel: string;
  cancelLabel?: string;
}

interface Pending {
  options: ConfirmOptions;
  resolve: (confirmed: boolean) => void;
}

/**
 * Promise-based confirmation for actions that can't be undone:
 * `if (!(await confirm({...}))) return;` and render `confirmDialog`.
 */
export function useConfirmDialog(): {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  confirmDialog: ReactNode;
} {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setPending({ options, resolve })),
    [],
  );

  const answer = (confirmed: boolean) => {
    pending?.resolve(confirmed);
    setPending(null);
  };

  const confirmDialog = (
    <Confirm
      isOpen={pending !== null}
      title={pending?.options.title ?? ""}
      content={pending?.options.body}
      confirm={pending?.options.confirmLabel ?? "Confirm"}
      cancel={pending?.options.cancelLabel ?? "Cancel"}
      confirmColor="warning"
      onConfirm={() => answer(true)}
      onClose={() => answer(false)}
    />
  );

  return { confirm, confirmDialog };
}
