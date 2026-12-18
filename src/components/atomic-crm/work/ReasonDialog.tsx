import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface ReasonDialogProps {
  title: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  onSubmit: (text: string) => void;
  onClose: () => void;
}

/** Asks for the short explanation a workflow step requires. */
export function ReasonDialog({
  title,
  label,
  placeholder,
  submitLabel,
  onSubmit,
  onClose,
}: ReasonDialogProps) {
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim().length < 3) return;
    onSubmit(text.trim());
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reason-text">{label}</Label>
            <Textarea
              id="reason-text"
              autoFocus
              rows={3}
              maxLength={500}
              value={text}
              placeholder={placeholder}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={text.trim().length < 3}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
