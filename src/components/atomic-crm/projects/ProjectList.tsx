import { useMemo, useState } from "react";
import { CanAccess, useGetList, useRedirect } from "ra-core";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Calendar,
  CheckCircle2,
  FileUp,
  Layers,
  MapPin,
  Plus,
  Search,
} from "lucide-react";
import { useActiveTenant } from "@/hooks/useTenant";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import type { Project } from "../types";
import { PROJECT_STAGES, findProjectStage } from "./projectStages";
import { AddProjectModal } from "./AddProjectModal";
import { ProjectAuthorityBadges } from "./ProjectAuthorityBadges";
import { ProjectImportDialog } from "./import/ProjectImportDialog";

/** Projects are filtered on the page, so load them all at once. */
const PROJECTS_PAGE_SIZE = 1000;

/**
 * Cancelled is a status, not a workflow stage: it gets its own chip after the
 * eight stages, is left out of the stage counts and is listed last.
 */
const CANCELLED_FILTER = "cancelled";
const isCancelled = (project: Project) => project.status === "cancelled";

export const ProjectList = () => {
  const { activeTenantId, isGroup } = useActiveTenant();
  const redirect = useRedirect();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [stageFilter, setStageFilter] = useState<string>("all");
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
  }, [tenantProjects, statusFilter, stageFilter, searchTerm]);

  const activeStageDef =
    stageFilter !== "all"
      ? PROJECT_STAGES.find((s) => s.id === stageFilter)
      : undefined;

  const getCompanyBadge = (tenantId: number) => {
    switch (tenantId) {
      case 1:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            GL · Goldland
          </span>
        );
      case 2:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-blue-500/15 text-blue-500 border border-blue-500/30">
            AT · Abbadi Tech
          </span>
        );
      case 3:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            CV · Casavera
          </span>
        );
      default:
        return null;
    }
  };

  const getStatusBadge = (status: Project["status"]) => {
    switch (status) {
      case "in_progress":
        return (
          <Badge
            variant="outline"
            className="bg-blue-500/10 text-blue-400 border-blue-500/30"
          >
            In Progress
          </Badge>
        );
      case "completed":
        return (
          <Badge
            variant="outline"
            className="bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
          >
            Completed
          </Badge>
        );
      case "on_hold":
        return (
          <Badge
            variant="outline"
            className="bg-amber-500/10 text-amber-400 border-amber-500/30"
          >
            On Hold
          </Badge>
        );
      case "delayed":
        return (
          <Badge
            variant="outline"
            className="bg-red-500/10 text-red-400 border-red-500/30"
          >
            Delayed
          </Badge>
        );
      case "cancelled":
        return (
          <Badge variant="outline" className="text-muted-foreground">
            Cancelled
          </Badge>
        );
    }
  };

  const formatAED = (value: number) => {
    return new Intl.NumberFormat("en-AE", {
      style: "currency",
      currency: "AED",
      maximumFractionDigits: 0,
    }).format(value);
  };

  return (
    <div className="w-full space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight">
            Projects &amp; Operations
          </h1>
          <p className="text-sm text-muted-foreground">
            {isGroup
              ? "Consolidated Group Project Tracking across Goldland, Abbadi Tech & Casavera"
              : "Operating Project Delivery & Milestone Execution"}
          </p>
        </div>

        {/* Search, Stage & Status Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search projects, ref, stage..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 w-60 rounded-md border border-input bg-background ps-8 pe-3 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          <select
            aria-label="Filter by Project Stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="all">All Stages ({tenantProjects.length})</option>
            {PROJECT_STAGES.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.order}. {stage.label} ({stageCounts[stage.id] || 0})
              </option>
            ))}
            <option value={CANCELLED_FILTER}>
              {PROJECT_STAGES.length + 1}. Cancelled ({cancelledCount})
            </option>
          </select>

          <select
            aria-label="Filter by Project Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="all">All Statuses</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="on_hold">On Hold</option>
            <option value="delayed">Delayed</option>
            <option value="cancelled">Cancelled</option>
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
              New Project
            </Button>
          </CanAccess>
        </div>
      </div>

      {/* 8-Stage Quick Filter Pills */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
              stageFilter === "all"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            All Stages ({tenantProjects.length})
          </button>
          {PROJECT_STAGES.map((stage) => {
            const count = stageCounts[stage.id] || 0;
            const isSelected = stageFilter === stage.id;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setStageFilter(isSelected ? "all" : stage.id)}
                title={stage.description}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {stage.order}. {stage.label}{" "}
                <span className="opacity-75">({count})</span>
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
            title="Projects marked as cancelled, whatever stage they reached"
            className={`px-3 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
              stageFilter === CANCELLED_FILTER
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {PROJECT_STAGES.length + 1}. Cancelled{" "}
            <span className="opacity-75">({cancelledCount})</span>
          </button>
        </div>

        {activeStageDef && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-muted/40 border border-border text-xs">
            <span className="text-muted-foreground">
              <strong className="text-foreground">
                Stage {activeStageDef.order}: {activeStageDef.label}
              </strong>{" "}
              — {activeStageDef.description}
            </span>
            <button
              type="button"
              onClick={() => setStageFilter("all")}
              className="text-primary hover:underline shrink-0 cursor-pointer"
            >
              Clear filter
            </button>
          </div>
        )}
      </div>

      {/* Project Cards Grid */}
      {isPending ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-48 rounded-lg bg-muted/40 animate-pulse"
            />
          ))}
        </div>
      ) : filteredProjects.length === 0 ? (
        <Card className="p-12 text-center space-y-3">
          <Layers className="h-12 w-12 mx-auto text-muted-foreground opacity-50" />
          <div>
            <h3 className="text-base font-semibold">No projects found</h3>
            <p className="text-xs text-muted-foreground mt-1">
              {tenantProjects.length === 0
                ? "Create your first project to start tracking authority approvals and site execution."
                : "No projects match the selected operating company, stage, and filters."}
            </p>
          </div>
          <CanAccess resource="projects" action="create">
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => setIsAddModalOpen(true)}
            >
              <Plus className="h-4 w-4" />
              New Project
            </Button>
          </CanAccess>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map((project) => {
            const stageDef = findProjectStage(project.current_stage);
            return (
              <Card
                key={project.id}
                onClick={() => redirect(`/projects/${project.id}/show`)}
                className="cursor-pointer hover:border-primary/50 hover:shadow-md transition-all flex flex-col justify-between"
              >
                <CardHeader className="pb-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    {getCompanyBadge(project.tenant_id)}
                    {getStatusBadge(project.status)}
                  </div>
                  <div>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {project.reference_no}
                    </span>
                    <CardTitle className="text-sm font-semibold line-clamp-2 mt-0.5">
                      {project.name}
                    </CardTitle>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 pt-0">
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {project.scope_summary}
                  </p>

                  <ProjectAuthorityBadges project={project} />

                  {/* Stage badge & progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <Badge
                        variant="outline"
                        className={`text-[11px] font-medium ${stageDef.badgeClass}`}
                      >
                        {stageDef.order}. {stageDef.label}
                      </Badge>
                      <span className="font-semibold text-primary tabular-nums">
                        {project.progress_percent}%
                      </span>
                    </div>
                    <Progress
                      value={project.progress_percent}
                      className="h-1.5"
                    />
                  </div>

                  {/* Meta details */}
                  <div className="pt-2 border-t border-border/60 grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                    <div className="flex items-center gap-1.5 truncate">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{project.site_location}</span>
                    </div>
                    <div className="flex items-center justify-end font-semibold text-foreground">
                      {formatAED(project.contract_value)}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3 w-3 shrink-0" />
                      <span>
                        {project.target_completion_date
                          ? `Due: ${project.target_completion_date}`
                          : "No due date"}
                      </span>
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
                      <span>
                        {project.milestones.filter((m) => m.completed).length} /{" "}
                        {project.milestones.length} Done
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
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
