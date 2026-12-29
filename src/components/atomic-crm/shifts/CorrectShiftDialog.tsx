import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { Textarea } from "@/components/ui/textarea";
import { localDateInput } from "../work/taskGroups";
import { correctShift } from "./shiftApi";
import type { WorkShift } from "./shiftTime";
import { SHIFT_KEY } from "./useShifts";

const toInput = (iso: string): string => {
  const date = new Date(iso);
  return `${localDateInput(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
};

interface CorrectShiftDialogProps {
  shift: WorkShift;
  personName: string;
  onClose: () => void;
}

/** A manager sets the right start and end of a shift, with a reason. */
export function CorrectShiftDialog({
  shift,
  personName,
  onClose,
}: CorrectShiftDialogProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [start, setStart] = useState(toInput(shift.started_at));
  // The recorded end of a forgotten shift is not when the person left.
  const [end, setEnd] = useState(
    shift.ended_at && !shift.needs_review ? toInput(shift.ended_at) : "",
  );
  const [reason, setReason] = useState("");
  const save = useMutation({
    mutationFn: () =>
      correctShift({
        shiftId: shift.id,
        startedAt: new Date(start).toISOString(),
        endedAt: new Date(end).toISOString(),
        reason,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: SHIFT_KEY });
      notify("Shift corrected", { type: "success" });
      onClose();
    },
  });
  const isReady = !!start && !!end && reason.trim().length >= 3;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isReady) save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Correct {personName}&rsquo;s shift</DialogTitle>
            <DialogDescription>
              Times are in your own time zone. The old times and your reason are
              kept in the audit log, and {personName} is told.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="shift-start">Start</Label>
              <Input
                id="shift-start"
                type="datetime-local"
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="shift-end">End</Label>
              <Input
                id="shift-end"
                type="datetime-local"
                value={end}
                onChange={(event) => setEnd(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="shift-reason">Reason</Label>
            <Textarea
              id="shift-reason"
              rows={2}
              maxLength={500}
              value={reason}
              placeholder="e.g. Forgot to clock out, left site at 6 pm"
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          {save.error && (
            <p role="alert" className="text-sm text-destructive">
              {save.error.message}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isReady || save.isPending}>
              Save correction
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
