import { useState } from "react";
import { useCanAccess } from "ra-core";
import { PhoneCall } from "lucide-react";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { CallSomeoneDialog } from "./CallSomeoneDialog";

/**
 * Top-bar button to ring a colleague. Shown only to people who hold the
 * "calls.create" permission; the database checks it again on every call.
 */
export function CallButton() {
  const { canAccess } = useCanAccess({ resource: "calls", action: "create" });
  const [isOpen, setIsOpen] = useState(false);
  if (!canAccess || !isSupabaseBackendAvailable()) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex size-9 items-center justify-center rounded-lg text-secondary-foreground/70 transition-colors hover:bg-secondary/60 hover:text-secondary-foreground focus:outline-none"
        title="Call a colleague"
        aria-label="Call a colleague"
      >
        <PhoneCall className="size-4" />
      </button>
      {isOpen && <CallSomeoneDialog onClose={() => setIsOpen(false)} />}
    </>
  );
}
