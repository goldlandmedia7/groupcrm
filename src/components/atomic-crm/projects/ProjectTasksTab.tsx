import { useState } from "react";
import { ListTodo, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { AssignTaskDialog } from "../work/AssignTaskDialog";
import { TaskCard } from "../work/TaskCard";
import { TaskDrawer } from "../work/TaskDrawer";
import { useTaskActionRunner } from "../work/useTaskActionRunner";
import {
  useAssignablePeople,
  useTasks,
  useWorkContext,
  useWorkLiveUpdates,
} from "../work/useWorkData";
import {
  STATUS_LABELS,
  TASK_STATUSES,
  personName,
  type TaskStatus,
} from "../work/workTypes";
import type { Project } from "../types";

interface ProjectTasksTabProps {
  project: Project;
}

/** The project's tasks, using the same live workflow as My Day. */
export const ProjectTasksTab = ({ project }: ProjectTasksTabProps) => {
  if (!isSupabaseBackendAvailable()) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        Project tasks need the live backend and are not available in the demo
        data mode.
      </p>
    );
  }
  return <ProjectTasks project={project} />;
};

function ProjectTasks({ project }: ProjectTasksTabProps) {
  const baseContext = useWorkContext();
  const projectId = Number(project.id);
  const context = {
    ...baseContext,
    tenantId: project.tenant_id,
    workTenantId: project.tenant_id,
  };
  const [statusFilter, setStatusFilter] = useState<TaskStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);
  const [openTaskId, setOpenTaskId] = useState<number | null>(null);
  const runner = useTaskActionRunner();
  useWorkLiveUpdates();
  const { byId } = useAssignablePeople(project.tenant_id);
  const tasksQuery = useTasks({ tenantId: project.tenant_id, projectId });
  const tasks = tasksQuery.data ?? [];

  const query = search.trim().toLowerCase();
  const visible = tasks.filter(
    (task) =>
      (statusFilter === "all" || task.status === statusFilter) &&
      (!query ||
        task.text.toLowerCase().includes(query) ||
        personName(byId.get(task.assignee_user_id ?? ""))
          .toLowerCase()
          .includes(query)),
  );
  const doneCount = tasks.filter((task) => task.status === "done").length;
  const countable = tasks.filter((task) => task.status !== "cancelled").length;
  const openTask = tasks.find((task) => task.id === openTaskId);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <ListTodo className="size-4" /> Project tasks
          </h2>
          <p className="text-sm text-muted-foreground">
            {doneCount} of {countable} done
          </p>
        </div>
        <Button className="h-11 sm:h-9" onClick={() => setIsAssigning(true)}>
          <Plus className="mr-2 size-4" /> Add task
        </Button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-10 pl-9"
            aria-label="Search project tasks"
            placeholder="Search task or person"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <select
          aria-label="Filter by status"
          className="h-10 rounded-md border bg-background px-2 text-sm"
          value={statusFilter}
          onChange={(event) =>
            setStatusFilter(event.target.value as TaskStatus | "all")
          }
        >
          <option value="all">All statuses</option>
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>

      {tasksQuery.error && (
        <p role="alert" className="text-sm text-destructive">
          {tasksQuery.error.message}
        </p>
      )}

      {tasksQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading tasks…</p>
      ) : visible.length ? (
        <div className="grid gap-2 lg:grid-cols-2">
          {visible.map((task) => (
            <TaskCard
              showRecord={false}
              key={task.id}
              task={task}
              viewerId={context.userId}
              people={byId}
              showAssignee
              onOpen={(item) => setOpenTaskId(item.id)}
              onAction={runner.run}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {tasks.length
            ? "No tasks match these filters."
            : "No tasks yet. Add the first one to start tracking this project."}
        </p>
      )}

      {openTask && (
        <TaskDrawer
          task={openTask}
          viewerId={context.userId}
          people={byId}
          onAction={runner.run}
          onClose={() => setOpenTaskId(null)}
        />
      )}
      {isAssigning && (
        <AssignTaskDialog
          context={context}
          projectId={projectId}
          onClose={() => setIsAssigning(false)}
        />
      )}
      {runner.dialog}
    </section>
  );
}
