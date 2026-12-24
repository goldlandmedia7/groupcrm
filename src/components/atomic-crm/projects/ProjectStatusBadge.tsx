import {
  Ban,
  CircleCheck,
  CirclePause,
  Loader,
  TriangleAlert,
} from "lucide-react";
import {
  StatusBadge,
  type StatusMotion,
  type StatusTone,
} from "../misc/StatusBadge";
import type { LucideIcon } from "lucide-react";
import { projectStatusLabel, type ProjectStatus } from "./projectStatus";

const STYLES: Record<
  ProjectStatus,
  { tone: StatusTone; icon: LucideIcon; motion: StatusMotion }
> = {
  in_progress: { tone: "info", icon: Loader, motion: "running" },
  delayed: { tone: "critical", icon: TriangleAlert, motion: "alert" },
  on_hold: { tone: "warning", icon: CirclePause, motion: "waiting" },
  completed: { tone: "good", icon: CircleCheck, motion: "arrive" },
  cancelled: { tone: "neutral", icon: Ban, motion: "none" },
};

export const ProjectStatusBadge = ({ status }: { status: ProjectStatus }) => {
  const style = STYLES[status] ?? STYLES.cancelled;
  return <StatusBadge label={projectStatusLabel(status)} {...style} />;
};
