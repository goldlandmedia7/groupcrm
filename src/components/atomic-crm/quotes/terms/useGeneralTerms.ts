import { useQuery } from "@tanstack/react-query";
import type { QuoteTermsSnapshot } from "../../types";
import { fetchPublishedTerms } from "./quotationTermsApi";

/**
 * The general terms a quotation prints: the copy frozen into it, or, for a
 * quotation saved before master terms existed, its company's published terms.
 * Display only; the quotation itself is not changed.
 */
export const useGeneralTerms = (
  tenantId: number | undefined,
  snapshot: QuoteTermsSnapshot | null | undefined,
): QuoteTermsSnapshot | null => {
  const needsFallback = !snapshot && tenantId != null;
  const { data = null } = useQuery({
    queryKey: ["quotation-terms", "published", tenantId],
    queryFn: () => fetchPublishedTerms(tenantId as number),
    enabled: needsFallback,
  });
  return snapshot ?? (needsFallback ? data : null);
};
