import { useState } from "react";
import { Eye, PencilLine, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { QuoteTermsContent } from "../../types";
import { TermsClausesEditor } from "./TermsClausesEditor";
import { cleanClauses } from "./termsClauses";
import { TermsPreview } from "./TermsPreview";

export interface DraftState extends QuoteTermsContent {
  change_note: string;
}

interface TermsDraftFormProps {
  initial: DraftState;
  hasDraft: boolean;
  draftVersion: number;
  publishedVersion: number | null;
  companyName: string;
  busy: boolean;
  onSave: (state: DraftState) => void;
  onPublish: (state: DraftState) => void;
  onDiscard: () => void;
}

const fieldClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary";

const cleaned = (state: DraftState): DraftState => ({
  introduction: state.introduction.trim(),
  preamble: state.preamble.trim(),
  clauses: cleanClauses(state.clauses),
  closing: state.closing.trim(),
  signatory_name: state.signatory_name.trim(),
  signatory_title: state.signatory_title.trim(),
  change_note: state.change_note.trim(),
});

/** Editor for the company's draft of the master terms. */
export const TermsDraftForm = ({
  initial,
  hasDraft,
  draftVersion,
  publishedVersion,
  companyName,
  busy,
  onSave,
  onPublish,
  onDiscard,
}: TermsDraftFormProps) => {
  const [state, setState] = useState<DraftState>(initial);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const dirty = JSON.stringify(state) !== JSON.stringify(initial);
  const ready = cleaned(state);
  const set = <K extends keyof DraftState>(key: K, value: DraftState[K]) =>
    setState((current) => ({ ...current, [key]: value }));

  const text = (
    key: Exclude<keyof DraftState, "clauses">,
    label: string,
    rows: number,
    max: number,
    hint?: string,
  ) => (
    <div className="space-y-1">
      <label
        htmlFor={`terms-${key}`}
        className="font-semibold text-muted-foreground"
      >
        {label}
      </label>
      <textarea
        id={`terms-${key}`}
        rows={rows}
        maxLength={max}
        placeholder={hint}
        value={state[key]}
        onChange={(e) => set(key, e.target.value)}
        className={fieldClass}
      />
    </div>
  );

  return (
    <Card className="space-y-4 p-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">
            {hasDraft
              ? `Draft of version ${draftVersion}`
              : `New version ${draftVersion}`}
          </h2>
          <p className="text-muted-foreground">
            {publishedVersion
              ? `Quotations use version ${publishedVersion} until you publish.`
              : "Nothing is published yet: new quotations have no general terms."}
            {!hasDraft && " Your first save starts a draft."}
          </p>
        </div>
        <div className="flex rounded-lg border border-border p-0.5">
          {(["edit", "preview"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {m === "edit" ? (
                <PencilLine className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              {m === "edit" ? "Edit" : "Preview"}
            </button>
          ))}
        </div>
      </div>

      {mode === "preview" ? (
        <TermsPreview content={ready} companyName={companyName} />
      ) : (
        <div className="space-y-4">
          {text(
            "introduction",
            "Introduction (after the client and project)",
            2,
            2000,
          )}
          {text("preamble", "Opening of the general terms", 2, 2000)}
          <div className="space-y-1">
            <span className="font-semibold text-muted-foreground">Clauses</span>
            <TermsClausesEditor
              clauses={state.clauses}
              onChange={(clauses) => set("clauses", clauses)}
            />
          </div>
          {text("closing", "Closing statement", 3, 2000)}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="terms-signatory_name"
                className="font-semibold text-muted-foreground"
              >
                Signatory name
              </label>
              <input
                id="terms-signatory_name"
                maxLength={120}
                value={state.signatory_name}
                onChange={(e) => set("signatory_name", e.target.value)}
                className={fieldClass}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="terms-signatory_title"
                className="font-semibold text-muted-foreground"
              >
                Signatory title
              </label>
              <input
                id="terms-signatory_title"
                maxLength={120}
                value={state.signatory_title}
                onChange={(e) => set("signatory_title", e.target.value)}
                className={fieldClass}
              />
            </div>
          </div>
          {text(
            "change_note",
            "What changed (shown in the version history)",
            1,
            500,
            "e.g. Updated the refund clause",
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <div>
          {hasDraft && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-destructive"
              disabled={busy}
              onClick={onDiscard}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Discard draft
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ready.clauses.length === 0 && (
            <span className="text-muted-foreground">
              Add at least one clause to publish.
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !dirty}
            onClick={() => onSave(ready)}
          >
            Save draft
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={
              busy || ready.clauses.length === 0 || (!dirty && !hasDraft)
            }
            onClick={() => onPublish(ready)}
          >
            <Send className="h-3.5 w-3.5" />
            Publish version {draftVersion}
          </Button>
        </div>
      </div>
    </Card>
  );
};
