import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Lightbulb,
  Plus,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError } from "../misc/validation/FieldError";
import { fieldA11y, type FieldErrors } from "../misc/validation/formErrors";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { MAX_SECTION_ITEMS } from "./quoteSchema";
import { newSectionItem, type SectionItemDraft } from "./quoteFormModel";
import {
  deleteSnippet,
  fetchSnippets,
  saveSnippet,
  type SnippetKind,
} from "./terms/quotationTermsApi";

interface SectionItemsEditorProps {
  formId: string;
  /** Form field, e.g. "scopeItems"; item errors use `<field>.<index>.text`. */
  field: "scopeItems" | "exclusionItems";
  kind: SnippetKind;
  /** Singular noun for buttons and labels, e.g. "scope item". */
  noun: string;
  tenantId: number;
  items: SectionItemDraft[];
  errors: FieldErrors;
  onChange: (items: SectionItemDraft[]) => void;
  emptyHint: string;
}

const inputClass = (hasError: boolean) =>
  `w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary ${hasError ? "border-destructive" : "border-border"}`;

/** An ordered, editable list: scope of works or exclusions. */
export const SectionItemsEditor = ({
  formId,
  field,
  kind,
  noun,
  tenantId,
  items,
  errors,
  onChange,
  emptyHint,
}: SectionItemsEditorProps) => {
  const queryClient = useQueryClient();
  const canSuggest = isSupabaseBackendAvailable();
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [notesOpen, setNotesOpen] = useState<ReadonlySet<string>>(
    () => new Set(items.filter((i) => i.note).map((i) => i.id)),
  );
  const [suggestionError, setSuggestionError] = useState("");
  const queryKey = ["quotation-snippets", tenantId, kind];
  const { data: suggestions = [] } = useQuery({
    queryKey,
    queryFn: () => fetchSnippets(tenantId, kind),
    enabled: canSuggest,
  });

  const update = (index: number, patch: Partial<SectionItemDraft>) =>
    onChange(
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  const remove = (index: number) =>
    onChange(items.filter((_, i) => i !== index));
  const add = (text = "") => {
    if (items.length >= MAX_SECTION_ITEMS) return;
    onChange([...items, newSectionItem(text)]);
  };
  const runSuggestion = async (
    action: () => Promise<void>,
    failure: string,
  ) => {
    setSuggestionError("");
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey });
    } catch {
      setSuggestionError(failure);
    }
  };
  const used = new Set(items.map((i) => i.text.trim()));
  const offered = suggestions.filter((s) => !used.has(s.text));

  return (
    <div className="space-y-3">
      <FieldError formId={formId} field={field} errors={errors} />
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-center text-muted-foreground">
          {emptyHint}
        </p>
      ) : (
        <ol className="space-y-2">
          {items.map((item, index) => {
            const textField = `${field}.${index}.text`;
            const noteOpen = notesOpen.has(item.id) || Boolean(item.note);
            return (
              <li
                key={item.id}
                className="flex gap-2 rounded-lg border border-border/70 bg-muted/10 p-2"
              >
                <span className="w-5 shrink-0 pt-2 text-right tabular-nums text-muted-foreground">
                  {index + 1}.
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <textarea
                    rows={Math.min(
                      6,
                      Math.max(1, item.text.split("\n").length),
                    )}
                    maxLength={2000}
                    aria-label={`${noun} ${index + 1}`}
                    value={item.text}
                    onChange={(e) => update(index, { text: e.target.value })}
                    {...fieldA11y(formId, textField, errors)}
                    className={inputClass(Boolean(errors[textField]))}
                  />
                  <FieldError
                    formId={formId}
                    field={textField}
                    errors={errors}
                  />
                  {noteOpen && (
                    <textarea
                      rows={1}
                      maxLength={1000}
                      aria-label={`${noun} ${index + 1} note`}
                      placeholder="Optional note shown under this item"
                      value={item.note ?? ""}
                      onChange={(e) => update(index, { note: e.target.value })}
                      className={`${inputClass(false)} text-muted-foreground`}
                    />
                  )}
                </div>
                <div className="flex shrink-0 flex-col gap-0.5 sm:flex-row sm:items-start">
                  <IconButton
                    label={`Move ${noun} ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </IconButton>
                  <IconButton
                    label={`Move ${noun} ${index + 1} down`}
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </IconButton>
                  {!noteOpen && (
                    <IconButton
                      label={`Add a note to ${noun} ${index + 1}`}
                      onClick={() =>
                        setNotesOpen((open) => new Set(open).add(item.id))
                      }
                    >
                      <StickyNote className="h-3.5 w-3.5" />
                    </IconButton>
                  )}
                  {canSuggest && (
                    <IconButton
                      label={`Save ${noun} ${index + 1} as a suggestion`}
                      disabled={
                        !item.text.trim() ||
                        suggestions.some((s) => s.text === item.text.trim())
                      }
                      onClick={() =>
                        void runSuggestion(
                          () => saveSnippet(tenantId, kind, item.text),
                          "Could not save the suggestion.",
                        )
                      }
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </IconButton>
                  )}
                  <IconButton
                    label={`Remove ${noun} ${index + 1}`}
                    onClick={() => remove(index)}
                    danger
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => add()}
          disabled={items.length >= MAX_SECTION_ITEMS}
          className="h-7 gap-1 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          Add {noun}
        </Button>
        {canSuggest && suggestions.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={showSuggestions}
            onClick={() => setShowSuggestions((v) => !v)}
            className="h-7 gap-1 text-xs"
          >
            <Lightbulb className="h-3.5 w-3.5" />
            Saved suggestions ({offered.length})
          </Button>
        )}
      </div>
      {suggestionError && (
        <p role="alert" className="text-destructive">
          {suggestionError}
        </p>
      )}
      {showSuggestions && (
        <ul
          aria-label={`Saved ${noun} suggestions`}
          className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-muted/20 p-2"
        >
          {offered.length === 0 && (
            <li className="text-muted-foreground">
              All suggestions are in the list.
            </li>
          )}
          {offered.map((suggestion) => (
            <li
              key={suggestion.id}
              className="flex max-w-full items-center rounded-full border border-border bg-background"
            >
              <button
                type="button"
                onClick={() => add(suggestion.text)}
                className="truncate px-2.5 py-1 text-left hover:text-primary"
                title={suggestion.text}
              >
                + {suggestion.text}
              </button>
              <button
                type="button"
                aria-label={`Delete suggestion: ${suggestion.text}`}
                onClick={() =>
                  void runSuggestion(
                    () => deleteSnippet(suggestion.id),
                    "Only the person who saved a suggestion, or an admin, can delete it.",
                  )
                }
                className="pr-2 text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const IconButton = ({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    disabled={disabled}
    className={`rounded p-1.5 text-muted-foreground disabled:opacity-30 ${danger ? "hover:text-destructive" : "hover:text-foreground"} hover:bg-muted/60`}
  >
    {children}
  </button>
);
