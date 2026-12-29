import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ReportShiftHours } from "../shifts/ReportShiftHours";
import { dubaiToday } from "../shifts/shiftTime";
import { useDayShifts } from "../shifts/useShifts";
import { WORK_KEY } from "./useWorkData";
import { submitDailyReport } from "./workApi";
import type { WorkReport, WorkTask } from "./workTypes";

interface EndOfDayDialogProps {
  tenantId: number;
  userId: string | undefined;
  finishedToday: WorkTask[];
  openTasks: WorkTask[];
  existing?: WorkReport;
  onClose: () => void;
}

const bulletList = (tasks: WorkTask[]) =>
  tasks.map((task) => `- ${task.text}`).join("\n");

export function EndOfDayDialog({
  tenantId,
  userId,
  finishedToday,
  openTasks,
  existing,
  onClose,
}: EndOfDayDialogProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const shifts = useDayShifts(tenantId, dubaiToday());
  const [summary, setSummary] = useState(
    existing?.summary ??
      (finishedToday.length ? `Completed:\n${bulletList(finishedToday)}` : ""),
  );
  const [blockers, setBlockers] = useState(
    existing?.blockers ??
      openTasks
        .filter((task) => task.status === "on_hold")
        .map((task) => `- ${task.text}: ${task.hold_reason ?? "on hold"}`)
        .join("\n"),
  );
  const [plan, setPlan] = useState(
    existing?.plan_for_tomorrow ?? bulletList(openTasks.slice(0, 5)),
  );
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (summary.trim().length < 2) {
      setError("Write a short summary of your day.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await submitDailyReport({
        tenantId,
        summary,
        blockers,
        planForTomorrow: plan,
      });
      await queryClient.invalidateQueries({ queryKey: WORK_KEY });
      notify("End-of-day report sent to your manager", { type: "success" });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send the report.",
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
            <DialogTitle>End-of-day report</DialogTitle>
            <DialogDescription>
              Prefilled from today&rsquo;s tasks. Edit anything before sending;
              sending again today replaces your earlier report.
            </DialogDescription>
          </DialogHeader>
          {shifts.isSuccess && (
            <div className="rounded-md bg-muted/50 p-3">
              <ReportShiftHours
                shifts={shifts.data.filter((shift) => shift.user_id === userId)}
              />
              <p className="text-xs text-muted-foreground">
                Your manager sees these hours with this report.
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="eod-summary">What did you get done?</Label>
            <Textarea
              id="eod-summary"
              rows={5}
              maxLength={4000}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eod-blockers">Anything blocking you?</Label>
            <Textarea
              id="eod-blockers"
              rows={3}
              maxLength={4000}
              placeholder="Leave empty if nothing is blocking you"
              value={blockers}
              onChange={(event) => setBlockers(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eod-plan">Plan for tomorrow</Label>
            <Textarea
              id="eod-plan"
              rows={3}
              maxLength={4000}
              value={plan}
              onChange={(event) => setPlan(event.target.value)}
            />
          </div>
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
              Send report
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
