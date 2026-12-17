import { useEffect } from "react";
import { LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[100dvh] w-full max-w-2xl overflow-auto overscroll-contain rounded-t-xl border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:max-h-[92dvh] sm:rounded-xl sm:p-6"
      >
        <header className="mb-4 flex items-start justify-between gap-2">
          <h2 className="pt-2 text-lg font-semibold">{title}</h2>
          <button
            type="button"
            className="-mr-2 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
            onClick={close}
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function ModalActions({
  onClose,
  busy,
  submitLabel,
}: {
  onClose: () => void;
  busy: boolean;
  submitLabel: string;
}) {
  return (
    <footer className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
      <Button
        type="button"
        variant="outline"
        className="h-11 sm:h-9"
        onClick={onClose}
      >
        Cancel
      </Button>
      <Button type="submit" className="h-11 sm:h-9" disabled={busy}>
        {busy && <LoaderCircle className="mr-2 size-4 animate-spin" />}
        {submitLabel}
      </Button>
    </footer>
  );
}
