import { useMemo, useState } from "react";
import { CanAccess, useGetList, useRedirect } from "ra-core";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileUp, Layers, Plus, Search, X } from "lucide-react";
import { useActiveTenant } from "@/hooks/useTenant";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import type { Project } from "../types";
import { PROJECT_STAGES, findProjectStage } from "./projectStages";
import { AddProjectModal } from "./AddProjectModal";
import { ProjectImportDialog } from "./import/ProjectImportDialog";
import { ProjectTable } from "./ProjectTable";
import { useProjectPayments } from "./useProjectPayments";
import { ProjectsSummary } from "./ProjectsSummary";
import { ProjectInsights } from "./ProjectInsights";
import { ProjectStagePipeline } from "./ProjectStagePipeline";
import { focusLabel, matchesFocus, type ProjectFocus } from "./projectFocus";
import { PROJECT_STATUSES } from "./projectStatus";
import { StatCardsSkeleton, TableSkeleton } from "../misc/Skeletons";

/** Projects are filtered on the page, so load them all at once. */
const PROJECTS_PAGE_SIZE = 1000;

/**
 * Cancelled is a status, not a workflow stage: it gets its own chip after the
 * eight stages, is left out of the stage counts and is listed last.
 */
const CANCELLED_FILTER = "cancelled";
const isCancelled = (project: Project) => project.status === "cancelled";

const chipClass = (selected: boolean) =>
  `px-3 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
    selected
      ? "bg-primary text-primary-foreground border-primary"
      : "bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/50"
  }`;

export const ProjectList = () => {
  const { activeTenantId, isGroup } = useActiveTenant();
  const redirect = useRedirect();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [focus, setFocus] = useState<ProjectFocus | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const {
    data: projects = [],
    isPending,
    refetch,
  } = useGetList<Project>("projects", {
    pagination: { page: 1, perPage: PROJECTS_PAGE_SIZE },
    sort: { field: "created_at", order: "DESC" },
  });

  useRealtimeSync(() => {
    refetch();
  });

  const payments = useProjectPayments();

  const defaultTenantId =
    activeTenantId === "abbadi" ? 2 : activeTenantId === "casavera" ? 3 : 1;

  const tenantProjects = useMemo(() => {
    if (isGroup) return projects;
    const tenantNum =
      activeTenantId === "goldland"
        ? 1
        : activeTenantId === "abbadi"
          ? 2
          : activeTenantId === "casavera"
            ? 3
            : null;
    if (tenantNum === null) return projects;
    return projects.filter((p) => p.tenant_id === tenantNum);
  }, [projects, activeTenantId, isGroup]);

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of PROJECT_STAGES) counts[s.id] = 0;
    for (const p of tenantProjects) {
      if (isCancelled(p)) continue;
      const st = findProjectStage(p.current_stage);
      counts[st.id] = (counts[st.id] || 0) + 1;
    }
    return counts;
  }, [tenantProjects]);

  const cancelledCount = tenantProjects.filter(isCancelled).length;

  const filteredProjects = useMemo(() => {
    const matches = tenantProjects.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) {
        return false;
      }

      if (stageFilter === CANCELLED_FILTER) {
        if (!isCancelled(p)) return false;
      } else if (stageFilter !== "all") {
        if (isCancelled(p)) return false;
        const st = findProjectStage(p.current_stage);
        if (st.id !== stageFilter) return false;
      }

      if (focus && !matchesFocus(p, focus)) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const searchable = [
          p.name,
          p.reference_no,
          p.site_location,
          p.current_stage,
          ...(p.authorities ?? []),
        ];
        const isMatch = searchable.some((value) =>
          (value ?? "").toLowerCase().includes(q),
        );
        if (!isMatch) return false;
      }

      return true;
    });
    // Stable sort: newest first stays, cancelled projects move to the end.
    return [...matches].sort(
      (a, b) => Number(isCancelled(a)) - Number(isCancelled(b)),
    );
  }, [tenantProjects, statusFilter, stageFilter, searchTerm, focus]);

  const activeStageDef =
    stageFilter !== "all"
      ? PROJECT_STAGES.find((s) => s.id === stageFilter)
      : undefined;
  const isFiltered =
    stageFilter !== "all" ||
    statusFilter !== "all" ||
    searchTerm.trim() !== "" ||
    focus !== null;
  const showCompany =
    isGroup && new Set(tenantProjects.map((p) => p.tenant_id)).size > 1;

  const clearFilters = () => {
    setStageFilter("all");
    setStatusFilter("all");
    setSearchTerm("");
    setFocus(null);
  };

  return (
    <div className="w-full space-y-5 pb-16">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">
            Projects
          </h1>
          <p className="text-sm text-muted-foreground">
            Jobs with a paid advance, from site visit to handover.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto">
            <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search projects"
              placeholder="Search name, reference, authority"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 w-full sm:w-72 min-[1440px]:focus:w-88 ui-search-expand rounded-md border border-input bg-background ps-8 pe-3 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          <select
            aria-label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="all">All statuses</option>
            {PROJECT_STATUSES.map((status) => (
              <option key={status.id} value={status.id}>
                {status.label}
              </option>
            ))}
          </select>

          <CanAccess resource="projects" action="create">
            <Button
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 text-xs"
              onClick={() => setIsImportOpen(true)}
            >
              <FileUp className="h-3.5 w-3.5" />
              Import
            </Button>
            <Button
              size="sm"
              className="h-9 gap-1.5 text-xs"
              onClick={() => setIsAddModalOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              New project
            </Button>
          </CanAccess>
        </div>
      </div>

      {isPending ? (
        <StatCardsSkeleton />
      ) : (
        <>
          <ProjectsSummary projects={tenantProjects} />
          <ProjectStagePipeline
            counts={stageCounts}
            selected={stageFilter}
            onSelect={setStageFilter}
          />
          <ProjectInsights
            projects={tenantProjects}
            focus={focus}
            onFocus={setFocus}
          />
        </>
      )}

      <div className="space-y-2">
        <div
          role="group"
          aria-label="Filter by stage"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            aria-pressed={stageFilter === "all"}
            onClick={() => setStageFilter("all")}
            className={chipClass(stageFilter === "all")}
          >
            All stages{" "}
            <span className="opacity-75">({tenantProjects.length})</span>
          </button>
          {PROJECT_STAGES.map((stage) => {
            const isSelected = stageFilter === stage.id;
            return (
              <button
                key={stage.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setStageFilter(isSelected ? "all" : stage.id)}
                title={stage.description}
                className={chipClass(isSelected)}
              >
                {stage.order}. {stage.label}{" "}
                <span className="opacity-75">
                  ({stageCounts[stage.id] || 0})
                </span>
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={stageFilter === CANCELLED_FILTER}
            onClick={() =>
              setStageFilter(
                stageFilter === CANCELLED_FILTER ? "all" : CANCELLED_FILTER,
              )
            }
            title="Cancelled projects, whatever stage they reached"
            className={chipClass(stageFilter === CANCELLED_FILTER)}
          >
            {PROJECT_STAGES.length + 1}. Cancelled{" "}
            <span className="opacity-75">({cancelledCount})</span>
          </button>
        </div>

        {activeStageDef && (
          <p className="text-xs text-muted-foreground">
            {activeStageDef.description}
          </p>
        )}

        {focus && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Showing</span>
            <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 py-0.5 ps-2.5 pe-1 font-medium">
              {focusLabel(focus)}
              <button
                type="button"
                onClick={() => setFocus(null)}
                aria-label={`Stop showing only: ${focusLabel(focus)}`}
                className="inline-flex size-5 items-center justify-center rounded-full hover:bg-muted cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          </div>
        )}
      </div>

      {isPending ? (
        <TableSkeleton label="Loading projects" columns={6} />
      ) : filteredProjects.length === 0 ? (
        <Card className="space-y-3 p-12 text-center">
          <Layers className="mx-auto h-10 w-10 text-muted-foreground opacity-50" />
          {isFiltered && tenantProjects.length > 0 ? (
            <>
              <h3 className="text-base font-semibold">
                No projects match these filters
              </h3>
              <div>
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              </div>
            </>
          ) : (
            <>
              <div>
                <h3 className="text-base font-semibold">No projects yet</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  A lead becomes a project once the advance is paid. You can
                  also add or import projects here.
                </p>
              </div>
              <CanAccess resource="projects" action="create">
                <div>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    onClick={() => setIsAddModalOpen(true)}
                  >
                    <Plus className="h-4 w-4" />
                    New project
                  </Button>
                </div>
              </CanAccess>
            </>
          )}
        </Card>
      ) : (
        <div className="ui-handoff">
          <ProjectTable
            projects={filteredProjects}
            payments={payments}
            showCompany={showCompany}
            onOpen={(project) => redirect(`/projects/${project.id}/show`)}
          />
        </div>
      )}

      <AddProjectModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onCreated={() => refetch()}
        defaultTenantId={defaultTenantId}
      />
      <ProjectImportDialog
        key={defaultTenantId}
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImported={() => refetch()}
        defaultTenantId={defaultTenantId}
      />
    </div>
  );
};

export default ProjectList;
