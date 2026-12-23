import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCanAccess, useNotify } from "ra-core";
import { ListChecks, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  CHECKLIST_TITLE_MAX,
  addChecklistItem,
  deleteChecklistItem,
  listChecklist,
  setChecklistItemDone,
} from "./checklistApi";
import { WORK_KEY } from "./useWorkData";
import type { WorkTask } from "./workTypes";
import { LinesSkeleton } from "../misc/Skeletons";

interface TaskChecklistProps {
  task: WorkTask;
}

/** The steps inside a task: tick them off, add or remove them. */
export function TaskChecklist({ task }: TaskChecklistProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const { canAccess: canEditTasks = false } = useCanAccess({
    resource: "tasks",
    action: "edit",
  });
  const isLocked = task.status === "done" || task.status === "cancelled";
  const canChange = canEditTasks && !isLocked;
  const checklist = useQuery({
    queryKey: [...WORK_KEY, "checklist", task.id],
    queryFn: () => listChecklist(task.id),
    meta: { persist: false },
  });
  const items = checklist.data ?? [];
  const doneCount = items.filter((item) => item.is_done).length;

  // Every change refreshes the checklist, the card progress and the history.
  const run = async (change: () => Promise<void>) => {
    setIsBusy(true);
    try {
      await change();
      await queryClient.invalidateQueries({ queryKey: WORK_KEY });
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Checklist update failed",
        {
          type: "error",
        },
      );
    } finally {
      setIsBusy(false);
    }
  };

  const addStep = (event: FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    void run(async () => {
      await addChecklistItem(task.id, clean);
      setTitle("");
    });
  };

  if (!checklist.isLoading && items.length === 0 && !canChange) return null;

  return (
    <section className="space-y-2" aria-label="Checklist">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ListChecks className="size-4" /> Checklist
        {items.length > 0 && (
          <span className="font-normal text-muted-foreground">
            {doneCount}/{items.length}
          </span>
        )}
      </h3>
      {items.length > 0 && (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Checklist progress"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={doneCount}
        >
          <div
            className="h-full bg-primary transition-[width]"
            style={{ width: `${(doneCount / items.length) * 100}%` }}
          />
        </div>
      )}
      {checklist.isLoading ? (
        <LinesSkeleton label="Loading checklist" />
      ) : (
        <ul className="space-y-1">
          {items.map((item) => (
            <li
              key={item.id}
              className="group flex min-h-10 items-center gap-3 rounded-md px-1 hover:bg-muted/50"
            >
              <Checkbox
                checked={item.is_done}
                disabled={!canChange || isBusy}
                aria-label={item.title}
                onCheckedChange={(checked) =>
                  void run(() =>
                    setChecklistItemDone(item.id, checked === true),
                  )
                }
              />
              <span
                className={cn(
                  "min-w-0 flex-1 break-words text-sm",
                  item.is_done && "text-muted-foreground line-through",
                )}
              >
                {item.title}
              </span>
              {canChange && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                  aria-label={`Remove ${item.title}`}
                  disabled={isBusy}
                  onClick={() => void run(() => deleteChecklistItem(item.id))}
                >
                  <X className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canChange && (
        <form onSubmit={addStep} className="flex items-center gap-2">
          <Input
            aria-label="New checklist step"
            placeholder="Add a step…"
            maxLength={CHECKLIST_TITLE_MAX}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            size="icon"
            className="size-10 shrink-0 sm:size-9"
            aria-label="Add step"
            disabled={isBusy || !title.trim()}
          >
            <Plus className="size-4" />
          </Button>
        </form>
      )}
      {isLocked && items.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Reopen the task to change its checklist.
        </p>
      )}
    </section>
  );
}
