import type { QuoteTermsClause } from "../../types";

/** Same limit as the database. */
export const MAX_CLAUSES = 60;

/** Clauses ready to save: trimmed, empty sub-points and clauses dropped. */
export const cleanClauses = (clauses: QuoteTermsClause[]): QuoteTermsClause[] =>
  clauses
    .map((clause) => {
      const items = (clause.items ?? []).map((i) => i.trim()).filter(Boolean);
      return {
        id: clause.id,
        text: clause.text.trim(),
        ...(items.length ? { items } : {}),
      };
    })
    .filter((clause) => clause.text);
