import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ProjectNoteKind, ProjectReviewStatus } from "../../types";
import {
  MAX_NOTE_LENGTH,
  NOTE_KIND_LABELS,
  REVIEW_STATUSES,
  cleanDraft,
  noteDraftError,
  type NoteDraft,
} from "./projectNoteLabels";

interface ProjectNoteFormProps {
  initial?: NoteDraft;
  submitLabel: string;
  isSaving: boolean;
  onSubmit: (draft: NoteDraft) => Promise<boolean>;
  onCancel?: () => void;
}

const EMPTY_DRAFT: NoteDraft = {
  kind: "comment",
  review_status: null,
  text: "",
};

export const ProjectNoteForm = ({
  initial = EMPTY_DRAFT,
  submitLabel,
  isSaving,
  onSubmit,
  onCancel,
}: ProjectNoteFormProps) => {
  const fieldId = useId();
  const [draft, setDraft] = useState<NoteDraft>(initial);
  const [error, setError] = useState<string | null>(null);

  const setKind = (kind: ProjectNoteKind) =>
    setDraft((current) => ({
      ...current,
      kind,
      review_status:
        kind === "review" ? (current.review_status ?? "on_track") : null,
    }));

  const submit = async () => {
    const problem = noteDraftError(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    // A new note clears the box straight away, so what is typed next is never
    // wiped when the save finishes; on failure the text comes back.
    const isNewNote = !onCancel;
    const submitted = draft;
    if (isNewNote) setDraft(EMPTY_DRAFT);
    const isSaved = await onSubmit(cleanDraft(submitted));
    if (!isSaved && isNewNote) setDraft(submitted);
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Type of note"
          className="inline-flex rounded-md border border-border p-0.5"
        >
          {(Object.keys(NOTE_KIND_LABELS) as ProjectNoteKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={draft.kind === kind}
              onClick={() => setKind(kind)}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                draft.kind === kind
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {NOTE_KIND_LABELS[kind]}
            </button>
          ))}
        </div>
        {draft.kind === "review" && (
          <label className="flex items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Project is</span>
            <select
              aria-label="Review verdict"
              value={draft.review_status ?? ""}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  review_status: event.target.value as ProjectReviewStatus,
                }))
              }
              className="h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            >
              {REVIEW_STATUSES.map((status) => (
                <option key={status.id} value={status.id}>
                  {status.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <label htmlFor={`${fieldId}-text`} className="sr-only">
        {draft.kind === "review" ? "Review" : "Comment"}
      </label>
      <textarea
        id={`${fieldId}-text`}
        value={draft.text}
        maxLength={MAX_NOTE_LENGTH}
        rows={3}
        onChange={(event) => {
          setDraft((current) => ({ ...current, text: event.target.value }));
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            submit();
          }
        }}
        placeholder={
          draft.kind === "review"
            ? "What is going well, what is blocking, what happens next?"
            : "Add a comment for the team…"
        }
        aria-invalid={Boolean(error)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-1 focus:ring-ring"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : (
          <span className="text-[11px] text-muted-foreground">
            Ctrl + Enter to post
          </span>
        )}
        <div className="flex gap-2">
          {onCancel && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
          <Button type="submit" size="sm" disabled={isSaving}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
};
