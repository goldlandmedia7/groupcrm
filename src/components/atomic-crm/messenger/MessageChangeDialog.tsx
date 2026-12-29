import { useState, type FormEvent } from "react";
import { useNotify } from "ra-core";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { Message } from "../types";
import { deleteMessage, editMessage } from "./chatApi";
import { removeChatFiles } from "./chatFiles";

export interface MessageChange {
  kind: "edit" | "delete";
  message: Message;
}

interface MessageChangeDialogProps {
  change: MessageChange;
  onClose: () => void;
  /** Called after the change is saved. */
  onSaved: () => void;
}

/** Edits, or confirms deleting, one of the person's own messages. */
export const MessageChangeDialog = ({
  change: { kind, message },
  onClose,
  onSaved,
}: MessageChangeDialogProps) => {
  const notify = useNotify();
  const [text, setText] = useState(message.body ?? "");
  const save = useMutation({
    mutationFn: async () => {
      if (kind === "edit") return editMessage(message.id, text.trim());
      await deleteMessage(message.id);
      // The message is gone either way; say so if its file could not follow.
      await removeChatFiles(message.attachments ?? []).catch((error: Error) =>
        notify(error.message, { type: "warning" }),
      );
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  const isUnchanged =
    kind === "edit" && (!text.trim() || text.trim() === message.body);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isUnchanged) save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {kind === "edit" ? "Edit message" : "Delete this message?"}
            </DialogTitle>
            <DialogDescription>
              {kind === "edit"
                ? "Everyone in the chat sees that it was edited."
                : "It is removed for everyone and cannot be brought back."}
            </DialogDescription>
          </DialogHeader>
          {kind === "edit" && (
            <Textarea
              aria-label="Message text"
              autoFocus
              rows={4}
              maxLength={10000}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          )}
          {save.error && (
            <p role="alert" className="text-sm text-destructive">
              {save.error.message}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={kind === "edit" ? "default" : "destructive"}
              disabled={isUnchanged || save.isPending}
            >
              {kind === "edit" ? "Save" : "Delete message"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
