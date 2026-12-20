import { useState, type FormEvent } from "react";
import { useNotify } from "ra-core";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { personName, type WorkPerson } from "../work/workTypes";
import { createTaskFromOutcome, type MeetingOutcome } from "./outcomesApi";

const SELECT_CLASS =
  "mt-1 h-11 w-full rounded-md border bg-background px-3 text-base sm:h-10 sm:text-sm";

interface CreateTaskFromOutcomeDialogProps {
  outcome: MeetingOutcome;
  people: WorkPerson[];
  isLoadingPeople: boolean;
  onClose: () => void;
  onCreated: () => void;
}

/** Turns an action item into a task: who does it, and by when. */
export function CreateTaskFromOutcomeDialog({
  outcome,
  people,
  isLoadingPeople,
  onClose,
  onCreated,
}: CreateTaskFromOutcomeDialogProps) {
  const notify = useNotify();
  const [assignee, setAssignee] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!assignee) return;
    setIsSaving(true);
    try {
      await createTaskFromOutcome(
        outcome.id,
        assignee,
        dueDay ? new Date(`${dueDay}T18:00`).toISOString() : null,
      );
      notify("Task created", { type: "success" });
      onCreated();
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not create the task",
        {
          type: "error",
        },
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Create a task</DialogTitle>
            <DialogDescription className="break-words">
              {outcome.decision}
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="outcome-task-assignee">Assign to</Label>
            <select
              id="outcome-task-assignee"
              className={SELECT_CLASS}
              value={assignee}
              disabled={isLoadingPeople}
              onChange={(event) => setAssignee(event.target.value)}
            >
              <option value="">Choose a person</option>
              {people.map((person) => (
                <option key={person.user_id} value={person.user_id}>
                  {personName(person)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="outcome-task-due">Due date (optional)</Label>
            <Input
              id="outcome-task-due"
              type="date"
              className="mt-1 h-11 sm:h-10"
              value={dueDay}
              onChange={(event) => setDueDay(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!assignee || isSaving}>
              {isSaving ? "Creating…" : "Create task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
