import {
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  Clock,
  FileCheck2,
  FileWarning,
  Flag,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Project } from "../types";
import { formatProjectDate } from "./projectStatus";
import {
  authorityCheckpoints,
  upcomingDates,
  type CheckpointState,
  type UpcomingKind,
} from "./projectCheckpoints";

const STATE_STYLE: Record<
  CheckpointState,
  { label: string; icon: LucideIcon; className: string }
> = {
  completed: {
    label: "Completed",
    icon: CheckCircle2,
    className: "text-emerald-500",
  },
  approved: {
    label: "Approved",
    icon: ShieldCheck,
    className: "text-emerald-500",
  },
  under_review: {
    label: "Under review",
    icon: Clock,
    className: "text-blue-400",
  },
  revision_required: {
    label: "Revision required",
    icon: FileWarning,
    className: "text-amber-500",
  },
  pending_submission: {
    label: "Not submitted",
    icon: CircleDashed,
    className: "text-muted-foreground",
  },
  expired: {
    label: "Expired",
    icon: TriangleAlert,
    className: "text-red-500",
  },
  waiting: {
    label: "Waiting",
    icon: CircleDashed,
    className: "text-muted-foreground",
  },
};

const KIND_ICON: Record<UpcomingKind, LucideIcon> = {
  milestone: Flag,
  permit: ShieldCheck,
  document: FileCheck2,
  handover: CalendarClock,
};

interface ProjectCardProps {
  project: Project;
}

/** Each authority of the project with where it stands. */
export const AuthorityCheckpointsCard = ({ project }: ProjectCardProps) => {
  const checkpoints = authorityCheckpoints(project);
  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-bold">
          <FileCheck2 className="size-4 text-primary" />
          Authority checkpoints
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs">
        {checkpoints.length === 0 ? (
          <p className="text-muted-foreground">
            No authorities are listed for this project. Add them with Edit.
          </p>
        ) : (
          <ul className="divide-y divide-border/40">
            {checkpoints.map(({ authority, state, document }) => {
              const style = STATE_STYLE[state];
              const Icon = style.icon;
              return (
                <li
                  key={authority}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold text-foreground">
                      {authority}
                    </span>
                    {document && (
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {document.title}
                        {document.reference_no
                          ? ` · ${document.reference_no}`
                          : ""}
                      </span>
                    )}
                  </span>
                  <span
                    className={`flex shrink-0 items-center gap-1 font-semibold ${style.className}`}
                  >
                    <Icon className="size-3.5" />
                    {style.label}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};

/** The next dates that matter: milestone, permit and document expiries, handover. */
export const UpcomingDatesCard = ({ project }: ProjectCardProps) => {
  const dates = upcomingDates(project);
  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-bold">
          <CalendarClock className="size-4 text-emerald-500" />
          Coming up
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs">
        {dates.length === 0 ? (
          <p className="text-muted-foreground">
            No dates yet. Set milestone due dates, the permit expiry or the
            target handover to see them here.
          </p>
        ) : (
          <ul className="space-y-2">
            {dates.map((item) => {
              const Icon = KIND_ICON[item.kind];
              return (
                <li
                  key={`${item.kind}-${item.label}-${item.date}`}
                  className="flex items-start gap-2.5 rounded-lg border border-border/60 bg-muted/30 px-3 py-2"
                >
                  <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span
                      className="block truncate font-medium text-foreground"
                      title={item.label}
                    >
                      {item.label}
                    </span>
                    <span
                      className={`block text-[11px] font-semibold tabular-nums ${
                        item.isPast ? "text-red-500" : "text-muted-foreground"
                      }`}
                    >
                      {item.isPast
                        ? item.kind === "permit" || item.kind === "document"
                          ? "Expired · "
                          : "Overdue · "
                        : ""}
                      {formatProjectDate(item.date)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};
