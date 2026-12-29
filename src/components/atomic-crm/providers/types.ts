import type { DataProvider, Identifier, UpdateResult } from "ra-core";
import type { ConfigurationContextValue } from "../root/ConfigurationContext";
import type {
  Deal,
  Sale,
  SalesFormData,
  SearchResourceName,
  SearchResult,
  SignUpData,
} from "../types";

/** Records that belong to one operating company, chosen when they are created. */
export type TenantOwnedResource = "contacts" | "companies" | "deals";

/**
 * Custom methods the CRM screens call on top of the ra-core DataProvider.
 *
 * Both the Supabase and the FakeRest adapters must implement every method.
 * ra-core's DataProvider type accepts any extra key, so without this explicit
 * contract a missing method only fails at runtime ("is not a function").
 */
export type CrmDataProvider = DataProvider & {
  signUp: (
    data: SignUpData,
  ) => Promise<{ id: string; email: string; password: string }>;
  salesCreate: (data: SalesFormData) => Promise<Sale>;
  salesUpdate: (
    id: Identifier,
    data: Partial<Omit<SalesFormData, "password">>,
  ) => Promise<Sale>;
  updatePassword: (id: Identifier) => Promise<true>;
  unarchiveDeal: (deal: Deal) => Promise<UpdateResult[]>;
  isInitialized: () => Promise<boolean>;
  globalSearch: (
    query: string,
    resources: readonly SearchResourceName[],
    limit: number,
  ) => Promise<SearchResult[]>;
  mergeContacts: (
    sourceId: Identifier,
    targetId: Identifier,
  ) => Promise<unknown>;
  /** Operating companies where the signed-in person may add such a record. */
  getCreatableTenantIds: (resource: TenantOwnedResource) => Promise<number[]>;
  getConfiguration: () => Promise<ConfigurationContextValue>;
  updateConfiguration: (
    config: ConfigurationContextValue,
  ) => Promise<ConfigurationContextValue>;
};
