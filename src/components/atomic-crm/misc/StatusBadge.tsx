import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Colour family of a status; each comes with light and dark text inks. */
export type StatusTone = "info" | "good" | "warning" | "critical" | "neutral";

/**
 * How the icon moves (only when the user allows motion):
 * running - turns slowly, for work in progress;
 * arrive  - pops in once, for a finished state;
 * alert   - pulses softly, for something that needs action;
 * waiting - ticks gently, for a state waiting on someone else;
 * none    - stays still.
 */
export type StatusMotion = "running" | "arrive" | "alert" | "waiting" | "none";

const TONES: Record<StatusTone, string> = {
  info: "bg-blue-500/10 text-blue-600 border-blue-500/30 dark:text-blue-400",
  good: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:text-emerald-400",
  warning:
    "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400",
  critical: "bg-red-500/10 text-red-600 border-red-500/30 dark:text-red-400",
  neutral: "text-muted-foreground",
};

export interface StatusBadgeProps {
  label: string;
  tone: StatusTone;
  icon: LucideIcon;
  motion?: StatusMotion;
  className?: string;
}

/** A status with an icon and its words, so it never relies on colour alone. */
export const StatusBadge = ({
  label,
  tone,
  icon: Icon,
  motion = "none",
  className,
}: StatusBadgeProps) => (
  <Badge
    variant="outline"
    data-status-motion={motion}
    className={cn(
      "status-badge gap-1.5 whitespace-nowrap font-medium",
      TONES[tone],
      className,
    )}
  >
    <Icon aria-hidden="true" className="status-badge-icon size-3.5 shrink-0" />
    {label}
  </Badge>
);
