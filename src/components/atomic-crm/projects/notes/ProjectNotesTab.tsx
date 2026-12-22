import { useMemo, useState } from "react";
import {
  useCanAccess,
  useCreate,
  useDelete,
  useGetIdentity,
  useGetList,
  useGetMany,
  useNotify,
  useUpdate,
} from "ra-core";
import { MessageSquareText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { broadcastCrmMutation, useRealtimeSync } from "@/hooks/useRealtimeSync";
import { RelativeDate } from "../../misc/RelativeDate";
import type { Project, ProjectNote, ProjectNoteKind, Sale } from "../../types";
import { ProjectNoteForm } from "./ProjectNoteForm";
import { ProjectNoteItem } from "./ProjectNoteItem";
import { reviewStatusOf, type NoteDraft } from "./projectNoteLabels";

/** Notes shown on a project; older ones are rare enough not to page. */
const NOTES_PAGE_SIZE = 500;

type NoteFilter = "all" | ProjectNoteKind;

const errorMessage = (error: unknown, action: string) => {
  const message = error instanceof Error ? error.message : "";
  if (/row-level security|permission denied|42501/i.test(message)) {
    return `You are not allowed to ${action} this note.`;
  }
  return message
    ? `Could not ${action} the note: ${message}`
    : `Could not ${action} the note.`;
};

const saleName = (sale: Sale | undefined) =>
  sale ? `${sale.first_name} ${sale.last_name}`.trim() : "Former user";

export const ProjectNotesTab = ({ project }: { project: Project }) => {
  const notify = useNotify();
  const { data: identity } = useGetIdentity();
  const { canAccess: canManageNotes } = useCanAccess({
    resource: "projects",
    action: "delete",
  });
  const [filter, setFilter] = useState<NoteFilter>("all");
  const [create, { isPending: isCreating }] = useCreate<ProjectNote>();
  const [update, { isPending: isUpdating }] = useUpdate<ProjectNote>();
  const [deleteOne, { isPending: isDeleting }] = useDelete<ProjectNote>();

  const {
    data: notes = [],
    isPending,
    error,
    refetch,
  } = useGetList<ProjectNote>("project_notes", {
    filter: { project_id: project.id },
    sort: { field: "created_at", order: "DESC" },
    pagination: { page: 1, perPage: NOTES_PAGE_SIZE },
  });
  useRealtimeSync(() => {
    refetch();
  });

  const authorIds = useMemo(
    () => [
      ...new Set(notes.map((note) => note.sales_id).filter((id) => id != null)),
    ],
    [notes],
  );
  const { data: authors = [] } = useGetMany<Sale>(
    "sales",
    { ids: authorIds },
    { enabled: authorIds.length > 0 },
  );
  const authorName = (note: ProjectNote) =>
    saleName(authors.find((sale) => sale.id === note.sales_id));

  const latestReview = notes.find((note) => note.kind === "review");
  const latestVerdict = reviewStatusOf(latestReview?.review_status);
  const counts = {
    all: notes.length,
    comment: notes.filter((note) => note.kind === "comment").length,
    review: notes.filter((note) => note.kind === "review").length,
  };
  const visibleNotes =
    filter === "all" ? notes : notes.filter((note) => note.kind === filter);

  const changed = () => {
    broadcastCrmMutation("project_notes");
    refetch();
  };

  const addNote = async (draft: NoteDraft) => {
    const now = new Date().toISOString();
    try {
      await create(
        "project_notes",
        {
          data: {
            ...draft,
            project_id: project.id,
            tenant_id: project.tenant_id,
            sales_id: identity?.id ?? null,
            created_at: now,
            updated_at: now,
          },
        },
        { returnPromise: true },
      );
      notify(draft.kind === "review" ? "Review posted" : "Comment posted", {
        type: "success",
      });
      changed();
      return true;
    } catch (failure) {
      notify(errorMessage(failure, "post"), { type: "error" });
      return false;
    }
  };

  const saveNote = async (note: ProjectNote, draft: NoteDraft) => {
    try {
      await update(
        "project_notes",
        {
          id: note.id,
          data: { ...draft, updated_at: new Date().toISOString() },
          previousData: note,
        },
        { returnPromise: true },
      );
      changed();
      return true;
    } catch (failure) {
      notify(errorMessage(failure, "save"), { type: "error" });
      return false;
    }
  };

  const removeNote = async (note: ProjectNote) => {
    try {
      await deleteOne(
        "project_notes",
        { id: note.id, previousData: note },
        { returnPromise: true },
      );
      notify("Note deleted", { type: "success" });
      changed();
    } catch (failure) {
      notify(errorMessage(failure, "delete"), { type: "error" });
    }
  };

  return (
    <div className="space-y-4">
      {latestReview && latestVerdict && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
          <span className="font-semibold">Latest review:</span>
          <Badge variant="outline" className={latestVerdict.className}>
            {latestVerdict.label}
          </Badge>
          <span className="text-muted-foreground">
            by {authorName(latestReview)},{" "}
            <RelativeDate date={latestReview.created_at} />
          </span>
        </div>
      )}

      <div className="rounded-lg border border-border bg-card p-3">
        <ProjectNoteForm
          submitLabel="Post"
          isSaving={isCreating}
          onSubmit={addNote}
        />
      </div>

      <div className="flex items-center gap-1.5" role="group" aria-label="Show">
        {(
          [
            ["all", "All"],
            ["comment", "Comments"],
            ["review", "Reviews"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer ${
              filter === id
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {label} ({counts[id]})
          </button>
        ))}
      </div>

      {error ? (
        <p className="text-xs text-destructive" role="alert">
          Notes could not be loaded. Refresh the page to try again.
        </p>
      ) : isPending ? (
        <div className="h-24 rounded-lg bg-muted/40 animate-pulse" />
      ) : visibleNotes.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
          <MessageSquareText className="h-8 w-8 mx-auto mb-2 opacity-50" />
          {notes.length === 0
            ? "No comments or reviews yet. Start the project review above."
            : "Nothing of this type yet."}
        </div>
      ) : (
        <ul className="space-y-2">
          {visibleNotes.map((note) => {
            const isMine =
              identity?.id != null && note.sales_id === identity.id;
            return (
              <ProjectNoteItem
                key={note.id}
                note={note}
                authorName={authorName(note)}
                canEdit={isMine}
                canDelete={isMine || Boolean(canManageNotes)}
                isSaving={isUpdating || isDeleting}
                onSave={saveNote}
                onDelete={removeNote}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
};
