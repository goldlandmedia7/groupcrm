import type { KeyboardEvent } from "react";
import { MapPin } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Project, ProjectPayments } from "../types";
import { ProjectAuthorityBadges } from "./ProjectAuthorityBadges";
import { ProjectStatusBadge } from "./ProjectStatusBadge";
import { findProjectStage } from "./projectStages";
import {
  formatProjectDate,
  isProjectOverdue,
  projectCompanyName,
} from "./projectStatus";
import { contractWithVat } from "./projectVat";

interface ProjectTableProps {
  projects: Project[];
  /** By project id; a project missing here has payments the person may not see. */
  payments?: ReadonlyMap<string, ProjectPayments>;
  showCompany: boolean;
  onOpen: (project: Project) => void;
}

const formatAmount = (value: number) =>
  new Intl.NumberFormat("en-AE", { maximumFractionDigits: 0 }).format(value);

const openOnKey = (open: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    open();
  }
};

const Stage = ({ project }: { project: Project }) => {
  const stage = findProjectStage(project.current_stage);
  const progress = Math.min(100, Math.max(0, project.progress_percent || 0));
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="truncate">
          <span className="text-muted-foreground tabular-nums">
            {stage.order}.
          </span>{" "}
          {stage.label}
        </span>
        <span className="tabular-nums text-muted-foreground">{progress}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${stage.label}, ${progress}% complete`}
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={`h-full rounded-full ${
            project.status === "cancelled"
              ? "bg-muted-foreground/40"
              : "bg-primary"
          }`}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
};

const DueDate = ({ project }: { project: Project }) => {
  if (!project.target_completion_date) {
    return <span className="text-muted-foreground">No due date</span>;
  }
  return (
    <span className="whitespace-nowrap">
      {formatProjectDate(project.target_completion_date)}
      {isProjectOverdue(project) && (
        <span className="ms-1.5 text-[11px] font-medium text-destructive">
          Overdue
        </span>
      )}
    </span>
  );
};

const Milestones = ({ project }: { project: Project }) => {
  const milestones = project.milestones ?? [];
  if (milestones.length === 0) return null;
  const done = milestones.filter((m) => m.completed).length;
  return (
    <span className="tabular-nums">
      {done}/{milestones.length} milestones
    </span>
  );
};

/** The contract amount with VAT, under the amount before VAT. */
const WithVat = ({ contract }: { contract: number }) =>
  contract > 0 ? (
    <span className="block text-xs font-normal text-muted-foreground tabular-nums">
      With VAT {formatAmount(contractWithVat(Number(contract)).total)}
    </span>
  ) : null;

/** Paid, balance and payment due, under the contract amount. */
const Payments = ({ payments }: { payments?: ProjectPayments }) => {
  if (!payments) return null;
  return (
    <span className="block text-xs font-normal text-muted-foreground tabular-nums">
      <span className="block">Paid {formatAmount(payments.paid)}</span>
      {payments.contract_amount > 0 && (
        <span className="block">Balance {formatAmount(payments.balance)}</span>
      )}
      {payments.payment_due > 0 && (
        <span className="block font-medium text-foreground">
          Due {formatAmount(payments.payment_due)}
        </span>
      )}
    </span>
  );
};

const subtitle = (project: Project, showCompany: boolean) =>
  [project.reference_no, showCompany && projectCompanyName(project.tenant_id)]
    .filter(Boolean)
    .join(" · ");

/** Projects as a table on wide screens and as cards on phones. */
export const ProjectTable = ({
  projects,
  payments,
  showCompany,
  onOpen,
}: ProjectTableProps) => (
  <>
    <div className="hidden overflow-hidden rounded-lg border border-border bg-card md:block">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Project</TableHead>
            <TableHead className="w-52">Stage</TableHead>
            <TableHead className="hidden w-48 xl:table-cell">
              Authorities
            </TableHead>
            <TableHead className="w-32">Status</TableHead>
            <TableHead className="w-36">Due</TableHead>
            <TableHead className="w-36 text-right">Contract (AED)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {projects.map((project) => (
            <TableRow
              key={project.id}
              data-testid="project-row"
              tabIndex={0}
              onClick={() => onOpen(project)}
              onKeyDown={openOnKey(() => onOpen(project))}
              className={`cursor-pointer focus-visible:bg-muted/50 focus-visible:outline-none ${
                project.status === "cancelled" ? "text-muted-foreground" : ""
              }`}
            >
              <TableCell className="max-w-80">
                <span className="block truncate font-medium">
                  {project.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {subtitle(project, showCompany)}
                  {project.site_location && (
                    <>
                      {project.reference_no || showCompany ? " · " : ""}
                      {project.site_location}
                    </>
                  )}
                </span>
                <div className="mt-1.5 xl:hidden">
                  <ProjectAuthorityBadges project={project} />
                </div>
              </TableCell>
              <TableCell>
                <Stage project={project} />
              </TableCell>
              <TableCell className="hidden xl:table-cell">
                <ProjectAuthorityBadges project={project} />
              </TableCell>
              <TableCell>
                <ProjectStatusBadge status={project.status} />
              </TableCell>
              <TableCell className="text-xs">
                <DueDate project={project} />
                <span className="block text-muted-foreground">
                  <Milestones project={project} />
                </span>
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {project.contract_value > 0 ? (
                  formatAmount(project.contract_value)
                ) : (
                  <span className="font-normal text-muted-foreground">
                    Not set
                  </span>
                )}
                <WithVat contract={project.contract_value} />
                <Payments payments={payments?.get(String(project.id))} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>

    <ul className="space-y-2 md:hidden">
      {projects.map((project) => (
        <li
          key={project.id}
          data-testid="project-card"
          tabIndex={0}
          onClick={() => onOpen(project)}
          onKeyDown={openOnKey(() => onOpen(project))}
          className="cursor-pointer space-y-2 rounded-lg border border-border bg-card p-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{project.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {subtitle(project, showCompany)}
              </p>
            </div>
            <ProjectStatusBadge status={project.status} />
          </div>
          <Stage project={project} />
          <ProjectAuthorityBadges project={project} />
          <div className="flex items-end justify-between gap-2 text-xs text-muted-foreground">
            <div className="min-w-0 space-y-0.5">
              {project.site_location && (
                <p className="flex items-center gap-1 truncate">
                  <MapPin className="size-3 shrink-0" aria-hidden />
                  {project.site_location}
                </p>
              )}
              <p>
                <DueDate project={project} />
              </p>
            </div>
            <div className="shrink-0 text-right">
              {project.contract_value > 0 && (
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  AED {formatAmount(project.contract_value)}
                </span>
              )}
              <WithVat contract={project.contract_value} />
              <Payments payments={payments?.get(String(project.id))} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  </>
);
