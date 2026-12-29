import { cn } from "@/lib/utils";
import type { ShiftState } from "./shiftTime";

const STATES: Record<ShiftState | "none", { label: string; style: string }> = {
  working: {
    label: "Working",
    style: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  break: {
    label: "On break",
    style: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  finished: {
    label: "Finished",
    style: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  },
  review: {
    label: "Needs correction",
    style: "bg-red-500/15 text-red-700 dark:text-red-300",
  },
  none: { label: "Not clocked in", style: "bg-muted text-muted-foreground" },
};

export function ShiftStatusBadge({ state }: { state: ShiftState | null }) {
  const { label, style } = STATES[state ?? "none"];
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
        style,
      )}
    >
      {label}
    </span>
  );
}
