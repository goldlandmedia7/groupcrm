import { useEffect, useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface UseModalShortcutsOptions {
  isOpen: boolean;
  onClose: () => void;
  closeOnEscape?: boolean;
  /**
   * Forms: once the person has typed or picked anything, closing with the X,
   * Escape or a click outside asks "Discard your changes?" first. Render the
   * returned `discardPrompt` and use `requestClose` for the X button.
   */
  guardUnsavedChanges?: boolean;
}

/**
 * Standardized keyboard navigation (Escape to close), backdrop-click
 * dismissal and, for forms, a guard against losing what was typed.
 */
export const useModalShortcuts = ({
  isOpen,
  onClose,
  closeOnEscape = true,
  guardUnsavedChanges = false,
}: UseModalShortcutsOptions) => {
  const isDirty = useRef(false);
  const [isAsking, setIsAsking] = useState(false);

  // Anything typed or picked while the form is open counts as a change.
  useEffect(() => {
    if (!isOpen || !guardUnsavedChanges) return;
    isDirty.current = false;
    const markDirty = () => {
      isDirty.current = true;
    };
    document.addEventListener("input", markDirty, true);
    return () => document.removeEventListener("input", markDirty, true);
  }, [isOpen, guardUnsavedChanges]);

  const requestClose = useCallback(() => {
    if (guardUnsavedChanges && isDirty.current) {
      setIsAsking(true);
      return;
    }
    onClose();
  }, [guardUnsavedChanges, onClose]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !closeOnEscape || !isOpen) return;
      e.stopPropagation();
      // Escape on the "Discard?" question means "keep editing".
      if (isAsking) setIsAsking(false);
      else requestClose();
    },
    [isOpen, closeOnEscape, isAsking, requestClose],
  );

  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, handleKeyDown]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.target === e.currentTarget) {
        requestClose();
      }
    },
    [requestClose],
  );

  const discardPrompt = isAsking ? (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="discard-changes-title"
        className="w-full max-w-sm space-y-3 rounded-xl border bg-background p-5 shadow-xl"
      >
        <h2 id="discard-changes-title" className="text-base font-semibold">
          Discard your changes?
        </h2>
        <p className="text-sm text-muted-foreground">
          What you typed in this form has not been saved yet.
        </p>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            autoFocus
            onClick={() => setIsAsking(false)}
          >
            Keep editing
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setIsAsking(false);
              onClose();
            }}
          >
            Discard changes
          </Button>
        </div>
      </div>
    </div>
  ) : null;

  return { handleBackdropClick, requestClose, discardPrompt };
};

export default useModalShortcuts;
