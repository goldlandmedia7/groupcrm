import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { QuoteTermsClause } from "../../types";
import { MAX_CLAUSES } from "./termsClauses";

interface TermsClausesEditorProps {
  clauses: QuoteTermsClause[];
  onChange: (clauses: QuoteTermsClause[]) => void;
  disabled?: boolean;
}

let counter = 0;
const newClause = (): QuoteTermsClause => ({
  id: `clause-${Date.now()}-${counter++}`,
  text: "",
});

const fieldClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60";

/** The numbered clauses of the master terms; sub-points are one per line. */
export const TermsClausesEditor = ({
  clauses,
  onChange,
  disabled,
}: TermsClausesEditorProps) => {
  const update = (index: number, patch: Partial<QuoteTermsClause>) =>
    onChange(clauses.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= clauses.length) return;
    const next = [...clauses];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <ol className="space-y-2">
        {clauses.map((clause, index) => (
          <li
            key={clause.id}
            className="flex gap-2 rounded-lg border border-border/70 p-2"
          >
            <span className="w-6 shrink-0 pt-2 text-right font-semibold tabular-nums text-muted-foreground">
              {index + 1}.
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
              <textarea
                rows={Math.min(
                  6,
                  Math.max(2, Math.ceil(clause.text.length / 110)),
                )}
                maxLength={2000}
                aria-label={`Clause ${index + 1}`}
                value={clause.text}
                disabled={disabled}
                onChange={(e) => update(index, { text: e.target.value })}
                className={fieldClass}
              />
              <textarea
                rows={Math.max(1, clause.items?.length ?? 0)}
                aria-label={`Clause ${index + 1} sub-points, one per line`}
                placeholder="Optional sub-points, one per line (shown as a), b), …)"
                value={(clause.items ?? []).join("\n")}
                disabled={disabled}
                onChange={(e) => {
                  const items = e.target.value.split("\n");
                  update(index, {
                    items: items.some((item) => item.trim())
                      ? items
                      : undefined,
                  });
                }}
                className={`${fieldClass} text-muted-foreground`}
              />
            </div>
            {!disabled && (
              <div className="flex shrink-0 flex-col gap-0.5">
                <button
                  type="button"
                  aria-label={`Move clause ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted/60 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Move clause ${index + 1} down`}
                  disabled={index === clauses.length - 1}
                  onClick={() => move(index, 1)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted/60 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove clause ${index + 1}`}
                  onClick={() =>
                    onChange(clauses.filter((_, i) => i !== index))
                  }
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {!disabled && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1 text-xs"
          disabled={clauses.length >= MAX_CLAUSES}
          onClick={() => onChange([...clauses, newClause()])}
        >
          <Plus className="h-3.5 w-3.5" />
          Add clause
        </Button>
      )}
    </div>
  );
};
