import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotify } from "ra-core";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { getSupabaseClient } from "../providers/supabase/supabase";
import { WORK_KEY, useAssignablePeople, type WorkContext } from "./useWorkData";
import { createRecurrence, createTask } from "./workApi";
import {
  PRIORITY_LABELS,
  TASK_PRIORITIES,
  WEEKDAY_LABELS,
  personName,
  type TaskPriority,
} from "./workTypes";

const SELECT_CLASS =
  "mt-1 h-11 w-full rounded-md border bg-background px-3 text-base sm:h-10 sm:text-sm";
const WORK_WEEK = [1, 2, 3, 4, 5, 6];

const todayInput = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

interface AssignTaskDialogProps {
  context: WorkContext;
  /** Pre-selects and locks a project (project Tasks tab). */
  projectId?: number;
  onClose: () => void;
}

export function AssignTaskDialog({
  context,
  projectId,
  onClose,
}: AssignTaskDialogProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [tenantId, setTenantId] = useState(context.workTenantId);
  const { people, isLoading: isLoadingPeople } = useAssignablePeople(tenantId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignee, setAssignee] = useState(context.userId ?? "");
  const [dueDay, setDueDay] = useState(todayInput());
  const [dueTime, setDueTime] = useState("18:00");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [reviewRequired, setReviewRequired] = useState(false);
  const [project, setProject] = useState<number | null>(projectId ?? null);
  const [repeats, setRepeats] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>(WORK_WEEK);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const projects = useQuery({
    queryKey: [...WORK_KEY, "projects", tenantId],
    enabled: projectId === undefined,
    meta: { persist: false },
    queryFn: async () => {
      const { data, error: loadError } = await getSupabaseClient()
        .from("projects")
        .select("id, name, reference_no")
        .eq("tenant_id", tenantId)
        .order("name")
        .limit(300);
      if (loadError) throw loadError;
      return data ?? [];
    },
  });

  const toggleDay = (day: number) =>
    setWeekdays((days) =>
      days.includes(day)
        ? days.filter((item) => item !== day)
        : [...days, day].sort(),
    );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (title.trim().length < 2) return setError("Give the task a title.");
    if (!assignee) return setError("Choose who will do the task.");
    if (repeats && !weekdays.length)
      return setError("Pick at least one day for the task to repeat on.");
    setIsSaving(true);
    try {
      if (repeats) {
        await createRecurrence({
          tenant_id: tenantId,
          title: title.trim(),
          description: description.trim() || null,
          priority,
          assignee_user_id: assignee,
          review_required: reviewRequired,
          project_id: project,
          weekdays,
          due_time: dueTime,
        });
      } else {
        await createTask({
          tenantId,
          text: title,
          description,
          assigneeUserId: assignee,
          priority,
          dueDate: dueDay
            ? new Date(`${dueDay}T${dueTime || "18:00"}`).toISOString()
            : null,
          reviewRequired,
          projectId: project,
        });
      }
      await queryClient.invalidateQueries({ queryKey: WORK_KEY });
      notify(repeats ? "Recurring task saved" : "Task assigned", {
        type: "success",
      });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save the task.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Assign a task</DialogTitle>
          </DialogHeader>

          {context.tenantId === null && projectId === undefined && (
            <div>
              <Label htmlFor="task-company">Company</Label>
              <select
                id="task-company"
                className={SELECT_CLASS}
                value={tenantId}
                onChange={(event) => {
                  setTenantId(Number(event.target.value));
                  setProject(null);
                }}
              >
                {context.companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <Label htmlFor="task-title">Task</Label>
            <Input
              id="task-title"
              autoFocus
              className="mt-1 h-11 text-base sm:h-10 sm:text-sm"
              maxLength={200}
              placeholder="e.g. Send revised quotation to Al Noor"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="task-details">Details (optional)</Label>
            <Textarea
              id="task-details"
              className="mt-1"
              rows={2}
              maxLength={4000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="task-assignee">Assign to</Label>
              <select
                id="task-assignee"
                className={SELECT_CLASS}
                value={assignee}
                disabled={isLoadingPeople}
                onChange={(event) => setAssignee(event.target.value)}
              >
                <option value="">Choose a person</option>
                {people.map((person) => (
                  <option key={person.user_id} value={person.user_id}>
                    {person.user_id === context.userId
                      ? `Me (${personName(person)})`
                      : personName(person)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="task-priority">Priority</Label>
              <select
                id="task-priority"
                className={SELECT_CLASS}
                value={priority}
                onChange={(event) =>
                  setPriority(event.target.value as TaskPriority)
                }
              >
                {TASK_PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {PRIORITY_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={repeats}
              onChange={(event) => setRepeats(event.target.checked)}
            />
            Repeat this task (daily or weekly)
          </label>

          {repeats ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Repeat on</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((label, index) => {
                  const day = index + 1;
                  const isOn = weekdays.includes(day);
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={isOn}
                      onClick={() => toggleDay(day)}
                      className={cn(
                        "h-10 min-w-11 rounded-md border px-2 text-sm",
                        isOn
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-background",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <div className="sm:w-40">
                <Label htmlFor="task-repeat-time">Due by</Label>
                <Input
                  id="task-repeat-time"
                  type="time"
                  className="mt-1 h-11 sm:h-10"
                  value={dueTime}
                  onChange={(event) => setDueTime(event.target.value)}
                />
              </div>
            </fieldset>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="task-due-day">Due date</Label>
                <Input
                  id="task-due-day"
                  type="date"
                  className="mt-1 h-11 sm:h-10"
                  value={dueDay}
                  onChange={(event) => setDueDay(event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="task-due-time">Time</Label>
                <Input
                  id="task-due-time"
                  type="time"
                  className="mt-1 h-11 sm:h-10"
                  value={dueTime}
                  onChange={(event) => setDueTime(event.target.value)}
                />
              </div>
            </div>
          )}

          {projectId === undefined && (
            <div>
              <Label htmlFor="task-project">Project (optional)</Label>
              <select
                id="task-project"
                className={SELECT_CLASS}
                value={project ?? ""}
                onChange={(event) =>
                  setProject(
                    event.target.value ? Number(event.target.value) : null,
                  )
                }
              >
                <option value="">No project</option>
                {(projects.data ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.reference_no ? `${item.reference_no} · ` : ""}
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={reviewRequired}
              onChange={(event) => setReviewRequired(event.target.checked)}
            />
            I want to approve the work when it is done
          </label>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {repeats ? "Save recurring task" : "Assign task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
