import type { ReactNode } from "react";
import type { Project } from "../types";
import { CountUp } from "../misc/CountUp";
import { isProjectOverdue } from "./projectStatus";

const Figure = ({
  label,
  value,
  detail,
}: {
  label: string;
  value: ReactNode;
  detail: string;
}) => (
  <div className="min-w-0 bg-card px-3 py-3 sm:px-4">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 text-base font-semibold tabular-nums sm:text-lg">
      {value}
    </dd>
    <dd className="text-xs text-muted-foreground">{detail}</dd>
  </div>
);

// A plain space after "AED" lets a long total wrap there on a phone, never
// inside the number.
const formatAED = (value: number) =>
  new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    maximumFractionDigits: 0,
  })
    .format(value)
    .replace(/\u00a0/g, " ");

const count = (n: number) => `${n} ${n === 1 ? "project" : "projects"}`;

/** Headline figures for the projects in view. */
export const ProjectsSummary = ({ projects }: { projects: Project[] }) => {
  const live = projects.filter((p) => p.status !== "cancelled");
  const open = live.filter((p) => p.status !== "completed");
  const needsAttention = open.filter(
    (p) =>
      p.status === "delayed" || p.status === "on_hold" || isProjectOverdue(p),
  );
  const completed = live.filter((p) => p.status === "completed");
  const contractValue = live.reduce(
    (total, p) => total + (p.contract_value || 0),
    0,
  );
  const priced = live.filter((p) => (p.contract_value || 0) > 0).length;

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
      <Figure
        label="Open"
        value={<CountUp value={open.length} />}
        detail="Not completed or cancelled"
      />
      <Figure
        label="Needs attention"
        value={<CountUp value={needsAttention.length} />}
        detail="Delayed, on hold or overdue"
      />
      <Figure
        label="Completed"
        value={<CountUp value={completed.length} />}
        detail={`of ${count(live.length)}`}
      />
      <Figure
        label="Contract value"
        value={<CountUp value={contractValue} format={formatAED} />}
        detail={
          priced === live.length
            ? `Across ${count(live.length)}`
            : `${priced} of ${count(live.length)} priced`
        }
      />
    </dl>
  );
};
