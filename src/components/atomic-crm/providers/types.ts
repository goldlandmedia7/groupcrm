import type { DataProvider } from "ra-core";
import type { SearchResourceName, SearchResult } from "../types";

export type CrmDataProvider = DataProvider & {
  // The Supabase and FakeRest adapters expose the same custom search API.
  globalSearch: (
    query: string,
    resources: readonly SearchResourceName[],
    limit: number,
  ) => Promise<SearchResult[]>;
};
