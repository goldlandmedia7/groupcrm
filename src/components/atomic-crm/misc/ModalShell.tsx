import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";

interface ModalShellProps {
  /** Used to link the title for screen readers. */
  id: string;
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  /** Tailwind max width, e.g. "max-w-lg". */
  widthClass?: string;
  children: ReactNode;
}

/** Overlay, dialog semantics, Escape / backdrop close and a header. */
export function ModalShell({
  id,
  title,
  description,
  onClose,
  widthClass = "max-w-lg",
  children,
}: ModalShellProps) {
  const { handleBackdropClick, requestClose, discardPrompt } =
    useModalShortcuts({ isOpen: true, onClose, guardUnsavedChanges: true });
  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center overflow-y-auto bg-background/80 p-2 pad-safe sm:p-4 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className={cn(
          "my-8 w-full space-y-5 rounded-2xl border border-border bg-card p-6 shadow-2xl animate-in zoom-in-95 duration-150",
          widthClass,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div className="space-y-0.5">
            <h2
              id={`${id}-title`}
              className="text-base font-bold text-foreground"
            >
              {title}
            </h2>
            {description && (
              <p className="text-xs text-muted-foreground">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
      {discardPrompt}
    </div>
  );
}
