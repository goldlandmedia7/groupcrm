import { Badge } from "@/components/ui/badge";
import { projectStatusLabel, type ProjectStatus } from "./projectStatus";

const STYLES: Record<ProjectStatus, { badge: string; dot: string }> = {
  in_progress: {
    badge: "bg-blue-500/10 text-blue-600 border-blue-500/30 dark:text-blue-400",
    dot: "bg-blue-500",
  },
  delayed: {
    badge: "bg-red-500/10 text-red-600 border-red-500/30 dark:text-red-400",
    dot: "bg-red-500",
  },
  on_hold: {
    badge:
      "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400",
    dot: "bg-amber-500",
  },
  completed: {
    badge:
      "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:text-emerald-400",
    dot: "bg-emerald-500",
  },
  cancelled: {
    badge: "text-muted-foreground",
    dot: "bg-muted-foreground/60",
  },
};

export const ProjectStatusBadge = ({ status }: { status: ProjectStatus }) => {
  const style = STYLES[status] ?? STYLES.cancelled;
  return (
    <Badge
      variant="outline"
      className={`gap-1.5 whitespace-nowrap font-medium ${style.badge}`}
    >
      <span className={`size-1.5 rounded-full ${style.dot}`} aria-hidden />
      {projectStatusLabel(status)}
    </Badge>
  );
};
