import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RelativeDate } from "../../misc/RelativeDate";
import type { ProjectNote } from "../../types";
import { ProjectNoteForm } from "./ProjectNoteForm";
import {
  NOTE_KIND_LABELS,
  reviewStatusOf,
  type NoteDraft,
} from "./projectNoteLabels";

/** An edit within this long after posting is not worth an "edited" mark. */
const EDIT_GRACE_MS = 60 * 1000;

interface ProjectNoteItemProps {
  note: ProjectNote;
  authorName: string;
  canEdit: boolean;
  canDelete: boolean;
  isSaving: boolean;
  onSave: (note: ProjectNote, draft: NoteDraft) => Promise<boolean>;
  onDelete: (note: ProjectNote) => Promise<void>;
}

export const ProjectNoteItem = ({
  note,
  authorName,
  canEdit,
  canDelete,
  isSaving,
  onSave,
  onDelete,
}: ProjectNoteItemProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const verdict = reviewStatusOf(note.review_status);
  const isEdited =
    new Date(note.updated_at).getTime() - new Date(note.created_at).getTime() >
    EDIT_GRACE_MS;

  return (
    <li className="rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-foreground">{authorName}</span>
        <span className="text-muted-foreground">
          <RelativeDate date={note.created_at} />
          {isEdited && " · edited"}
        </span>
        <Badge variant="outline" className="text-[10px]">
          {NOTE_KIND_LABELS[note.kind]}
        </Badge>
        {verdict && (
          <Badge
            variant="outline"
            className={`text-[10px] ${verdict.className}`}
          >
            {verdict.label}
          </Badge>
        )}
      </div>

      {isEditing ? (
        <ProjectNoteForm
          initial={{
            kind: note.kind,
            review_status: note.review_status,
            text: note.text,
          }}
          submitLabel="Save"
          isSaving={isSaving}
          onCancel={() => setIsEditing(false)}
          onSubmit={async (draft) => {
            const isSaved = await onSave(note, draft);
            if (isSaved) setIsEditing(false);
            return isSaved;
          }}
        />
      ) : (
        <p className="text-sm whitespace-pre-wrap break-words">{note.text}</p>
      )}

      {!isEditing && (canEdit || canDelete) && (
        <div className="flex items-center gap-2 text-xs">
          {isConfirmingDelete ? (
            <>
              <span className="text-muted-foreground">Delete this note?</span>
              <Button
                size="sm"
                variant="destructive"
                disabled={isSaving}
                onClick={() => onDelete(note)}
              >
                Delete
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsConfirmingDelete(false)}
              >
                Keep
              </Button>
            </>
          ) : (
            <>
              {canEdit && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setIsEditing(true)}
                >
                  Edit
                </Button>
              )}
              {canDelete && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => setIsConfirmingDelete(true)}
                >
                  Delete
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
};
