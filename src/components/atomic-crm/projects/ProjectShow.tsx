import { useState, useEffect, type ReactNode } from "react";
import { useParams, Link, useSearchParams } from "react-router";
import { useCanAccess, useGetOne, useNotify, useUpdate } from "ra-core";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  User,
  Users,
  Building2,
  FileText,
  HardHat,
  CalendarRange,
  MessageSquareText,
  Pencil,
  Trash2,
  History,
  FolderOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { MilestonesTab } from "./MilestonesTab";
import { DailyLogsTab } from "./DailyLogsTab";
import { ProjectTasksTab } from "./ProjectTasksTab";
import { TeamTab } from "./TeamTab";
import { DocumentsNOCTab } from "./DocumentsNOCTab";
import { GanttTimelineTab } from "./GanttTimelineTab";
import { ProjectAdvanceSummary } from "./ProjectAdvanceSummary";
import {
  RecordDiscussionButton,
  RecordDiscussionPanel,
} from "../messenger/RecordDiscussion";
import { ProjectNotesTab } from "./notes/ProjectNotesTab";
import { RecordHistory } from "../history/RecordHistory";
import { ProjectAuthorityBadges } from "./ProjectAuthorityBadges";
import { EditProjectModal } from "./EditProjectModal";
import { DeleteProjectDialog } from "./DeleteProjectDialog";
import { ProjectLeadName } from "./ProjectLeadName";
import { ProjectStatusBadge } from "./ProjectStatusBadge";
import { ProjectFilesTab } from "../files/ProjectFilesTab";
import { formatProjectDate } from "./projectStatus";
import { PROJECT_STAGES, findProjectStage } from "./projectStages";
import type { Project } from "../types";
import { DetailSkeleton } from "../misc/Skeletons";

export const ProjectShow = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  type TabType =
    | "milestones"
    | "daily_logs"
    | "tasks"
    | "gantt"
    | "team"
    | "documents"
    | "files"
    | "notes"
    | "history";
  const validTabs: TabType[] = [
    "milestones",
    "daily_logs",
    "tasks",
    "gantt",
    "team",
    "documents",
    "files",
    "notes",
    "history",
  ];

  const initialTab = searchParams.get("tab") as TabType;
  const [activeTab, setActiveTab] = useState<TabType>(
    validTabs.includes(initialTab) ? initialTab : "milestones",
  );

  useEffect(() => {
    const currentTabParam = searchParams.get("tab") as TabType;
    if (
      currentTabParam &&
      validTabs.includes(currentTabParam) &&
      currentTabParam !== activeTab
    ) {
      setActiveTab(currentTabParam);
    }
  }, [searchParams]);

  const handleTabSelect = (tab: TabType) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const {
    data: project,
    isPending,
    refetch,
  } = useGetOne<Project>("projects", {
    id: id!,
  });
  const [updateProject, { isPending: isUpdatingStage }] = useUpdate<Project>();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const { canAccess: canEdit = false } = useCanAccess({
    resource: "projects",
    action: "edit",
  });
  const { canAccess: canDelete = false } = useCanAccess({
    resource: "projects",
    action: "delete",
  });
  const notify = useNotify();

  const handleStageChange = async (stageId: string) => {
    if (!project) return;
    const targetStage = findProjectStage(stageId);
    const updatedMilestones = (project.milestones || []).map((m, idx) => ({
      ...m,
      completed: idx < targetStage.order - 1 || targetStage.id === "completed",
    }));

    try {
      await updateProject(
        "projects",
        {
          id: project.id,
          data: {
            current_stage: targetStage.label,
            progress_percent: targetStage.progressPercent,
            status:
              targetStage.id === "completed"
                ? "completed"
                : project.status === "completed"
                  ? "in_progress"
                  : project.status,
            milestones: updatedMilestones,
          },
          previousData: project,
        },
        {
          onSuccess: () => {
            notify(`Project stage updated to "${targetStage.label}"`, {
              type: "success",
            });
            refetch();
          },
          onError: () => {
            notify("Failed to update project stage", { type: "error" });
          },
        },
      );
    } catch {
      // handled in onError
    }
  };

  if (isPending || !project) {
    return <DetailSkeleton label="Loading project" className="w-full" />;
  }

  const formatAED = (value: number) => {
    return new Intl.NumberFormat("en-AE", {
      style: "currency",
      currency: "AED",
      maximumFractionDigits: 0,
    }).format(value);
  };

  const getCompanyLabel = (tenantId: number) => {
    switch (tenantId) {
      case 1:
        return {
          name: "Goldland Contracting LLC",
          code: "GL",
          color: "bg-amber-500/15 text-amber-500 border-amber-500/30",
        };
      case 2:
        return {
          name: "Abbadi Tech Technical Services LLC",
          code: "AT",
          color: "bg-blue-500/15 text-blue-500 border-blue-500/30",
        };
      case 3:
        return {
          name: "Casavera Interiors LLC",
          code: "CV",
          color: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
        };
      default:
        return {
          name: "Group Project",
          code: "GP",
          color: "bg-slate-500/15 text-slate-500 border-slate-500/30",
        };
    }
  };

  const comp = getCompanyLabel(project.tenant_id);

  const completedMilestonesCount =
    project.milestones?.filter((m) => m.completed).length || 0;
  const totalMilestonesCount = project.milestones?.length || 0;
  const dailyLogsCount = project.daily_logs?.length || 0;
  const teamMembersCount = project.team_members?.length || 0;
  const documentsCount = project.noc_documents?.length || 0;

  return (
    <div className="w-full space-y-6 pb-16">
      {/* Top back & actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          to="/projects"
          className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Projects Directory
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <RecordDiscussionButton recordType="project" recordId={project.id} />
          {canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDialog("edit")}
            >
              <Pencil className="size-4" /> Edit
            </Button>
          )}
          {canDelete && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => setDialog("delete")}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-bold border ${comp.color}`}
          >
            {comp.code} · {comp.name}
          </span>
          <ProjectStatusBadge status={project.status} />
        </div>
      </div>

      {/* Project Banner Card */}
      <Card className="border-border/60 shadow-sm overflow-hidden">
        <CardHeader className="space-y-4 pb-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide tabular-nums text-primary">
                {project.reference_no}
              </span>
              <CardTitle className="text-2xl font-extrabold tracking-tight mt-0.5">
                {project.name}
              </CardTitle>
              <CardDescription className="text-xs max-w-3xl leading-relaxed text-muted-foreground">
                {project.scope_summary}
              </CardDescription>
              <ProjectAdvanceSummary project={project} />
              <ProjectAuthorityBadges project={project} />
              <RecordDiscussionPanel
                recordType="project"
                recordId={project.id}
                className="mt-2 max-w-3xl"
              />
            </div>
            <div className="text-left md:text-right shrink-0 p-3 rounded-xl bg-muted/40 border border-border/60">
              <span className={`${META_LABEL} block`}>
                Contract Value (AED)
              </span>
              <span className="text-2xl font-extrabold tracking-tight tabular-nums text-foreground">
                {formatAED(project.contract_value)}
              </span>
            </div>
          </div>

          {/* 8-Stage Project Workflow Stepper & Progress */}
          {(() => {
            const currentStageDef = findProjectStage(project.current_stage);
            return (
              <div className="pt-2 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-muted-foreground">
                      Project Stage:
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-xs font-semibold ${currentStageDef.badgeClass}`}
                    >
                      {currentStageDef.order}. {currentStageDef.label}
                    </Badge>
                    <span className="hidden md:inline text-muted-foreground">
                      — {currentStageDef.description}
                    </span>
                  </div>
                  <span className="font-bold text-primary tabular-nums">
                    {project.progress_percent}% Complete
                  </span>
                </div>

                <Progress value={project.progress_percent} className="h-2" />

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5 pt-1">
                  {PROJECT_STAGES.map((stage) => {
                    const isCompleted = stage.order < currentStageDef.order;
                    const isCurrent = stage.order === currentStageDef.order;
                    return (
                      <button
                        key={stage.id}
                        type="button"
                        disabled={isUpdatingStage || !canEdit}
                        onClick={() => handleStageChange(stage.id)}
                        title={
                          canEdit
                            ? stage.description
                            : "You can view this project but not change its stage"
                        }
                        className={`px-2 py-1.5 rounded-md border text-[11px] font-medium text-start transition-colors cursor-pointer truncate disabled:cursor-not-allowed disabled:opacity-70 ${
                          isCurrent
                            ? "bg-primary text-primary-foreground border-primary font-semibold"
                            : isCompleted
                              ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/20"
                              : "bg-muted/30 text-muted-foreground border-border hover:text-foreground hover:bg-muted/60"
                        }`}
                      >
                        {stage.order}. {stage.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </CardHeader>

        {/* Project Meta Info Strip */}
        <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4 py-3.5 border-t border-border/60 bg-muted/10">
          <MetaItem
            icon={<MapPin className="size-3.5 text-primary" />}
            label="Site Location"
            value={project.site_location}
            empty="Not set"
          />
          <MetaItem
            icon={<Calendar className="size-3.5 text-emerald-500" />}
            label="Target Handover"
            value={formatProjectDate(project.target_completion_date)}
            empty="Not set"
          />
          <MetaItem
            icon={<User className="size-3.5 text-blue-400" />}
            label="Project Lead"
            value={
              project.engineer_id == null ? null : (
                <ProjectLeadName leadId={project.engineer_id} />
              )
            }
            empty="Not assigned"
          />
          <MetaItem
            icon={<ShieldCheck className="size-3.5 text-primary" />}
            label="Authority Stage"
            value={project.current_stage}
            empty="Not set"
          />
        </CardContent>
      </Card>

      {/* Operational Hub Navigation Tabs */}
      <div className="border-b border-border/80">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => handleTabSelect("milestones")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "milestones"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <Building2 className="w-4 h-4" />
            Milestones & Approvals
            <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] bg-primary/10 text-primary">
              {completedMilestonesCount}/{totalMilestonesCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabSelect("daily_logs")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "daily_logs"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <HardHat className="w-4 h-4" />
            Project Daily Log
            {dailyLogsCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] bg-primary/10 text-primary">
                {dailyLogsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleTabSelect("tasks")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "tasks"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            Project Tasks
          </button>

          <button
            type="button"
            onClick={() => handleTabSelect("gantt")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "gantt"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <CalendarRange className="w-4 h-4" />
            Gantt Timeline
          </button>

          <button
            type="button"
            onClick={() => handleTabSelect("team")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "team"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <Users className="w-4 h-4" />
            Team & Key Contacts
            {teamMembersCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] bg-primary/10 text-primary">
                {teamMembersCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleTabSelect("documents")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "documents"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <FileText className="w-4 h-4" />
            Drawings & NOC Documents
            {documentsCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] bg-primary/10 text-primary">
                {documentsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleTabSelect("files")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "files"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            Files
          </button>

          <button
            type="button"
            onClick={() => handleTabSelect("notes")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "notes"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <MessageSquareText className="w-4 h-4" />
            Notes & Reviews
          </button>

          <button
            type="button"
            onClick={() => handleTabSelect("history")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap ${
              activeTab === "history"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
          >
            <History className="w-4 h-4" />
            History
          </button>
        </div>
      </div>

      {dialog === "edit" && (
        <EditProjectModal
          project={project}
          onClose={() => setDialog(null)}
          onSaved={() => void refetch()}
        />
      )}
      {dialog === "delete" && (
        <DeleteProjectDialog
          project={project}
          onClose={() => setDialog(null)}
          onCancelled={() => void refetch()}
        />
      )}

      {/* Tab Panes */}
      <div className="pt-2">
        {activeTab === "milestones" && (
          <MilestonesTab project={project} onRefresh={refetch} />
        )}

        {activeTab === "daily_logs" && (
          <DailyLogsTab project={project} onRefresh={refetch} />
        )}

        {activeTab === "tasks" && <ProjectTasksTab project={project} />}

        {activeTab === "gantt" && <GanttTimelineTab project={project} />}

        {activeTab === "team" && (
          <TeamTab project={project} onRefresh={refetch} />
        )}

        {activeTab === "documents" && (
          <DocumentsNOCTab project={project} onRefresh={refetch} />
        )}

        {activeTab === "files" && <ProjectFilesTab project={project} />}

        {activeTab === "notes" && <ProjectNotesTab project={project} />}

        {activeTab === "history" && (
          <section className="max-w-3xl space-y-3">
            <div>
              <h2 className="font-semibold">History</h2>
              <p className="text-sm text-muted-foreground">
                Who changed what on this project, newest first.
              </p>
            </div>
            <RecordHistory kind="project" recordId={Number(project.id)} />
          </section>
        )}
      </div>
    </div>
  );
};

const META_LABEL =
  "text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

interface MetaItemProps {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  empty: string;
}

/** One label and value of the project summary strip. */
const MetaItem = ({ icon, label, value, empty }: MetaItemProps) => (
  <div className="min-w-0 space-y-1">
    <span className={`${META_LABEL} flex items-center gap-1.5`}>
      {icon}
      {label}
    </span>
    {value ? (
      <p className="truncate text-sm font-semibold text-foreground">{value}</p>
    ) : (
      <p className="text-sm italic text-muted-foreground">{empty}</p>
    )}
  </div>
);

export default ProjectShow;
