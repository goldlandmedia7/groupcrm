import type { Project } from "../types";
import { permitState, type PermitState } from "./permitState";
import { formatProjectDate } from "./projectStatus";

const PERMIT_STYLE: Record<PermitState, { label: string; className: string }> =
  {
    expired: {
      label: "Permit expired",
      className: "bg-red-500/10 text-red-500 border-red-500/30",
    },
    expiring: {
      label: "Permit expires",
      className: "bg-amber-500/10 text-amber-500 border-amber-500/30",
    },
    valid: {
      label: "Permit until",
      className: "text-muted-foreground border-border",
    },
  };

export const ProjectAuthorityBadges = ({
  project,
}: {
  project: Pick<
    Project,
    "authorities" | "completed_authorities" | "permit_expiry_date"
  >;
}) => {
  const authorities = project.authorities ?? [];
  const completed = new Set(project.completed_authorities ?? []);
  const permit = permitState(project.permit_expiry_date);
  if (authorities.length === 0 && !permit) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {authorities.map((authority) => {
        const isDone = completed.has(authority);
        return (
          <span
            key={authority}
            title={isDone ? `${authority}: completion received` : authority}
            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
              isDone
                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                : "text-muted-foreground border-border"
            }`}
          >
            {isDone ? "✓ " : ""}
            {authority}
          </span>
        );
      })}
      {permit && (
        <span
          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${PERMIT_STYLE[permit].className}`}
        >
          {PERMIT_STYLE[permit].label}{" "}
          {formatProjectDate(project.permit_expiry_date)}
        </span>
      )}
    </div>
  );
};
