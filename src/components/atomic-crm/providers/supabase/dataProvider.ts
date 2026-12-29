import { supabaseDataProvider } from "ra-supabase-core";
import {
  HttpError,
  withLifecycleCallbacks,
  type DataProvider,
  type GetListParams,
  type Identifier,
  type ResourceCallbacks,
} from "ra-core";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import type { ConfigurationContextValue } from "../../root/ConfigurationContext";
import type {
  ContactNote,
  Deal,
  DealNote,
  RAFile,
  Sale,
  SalesFormData,
  SearchResourceName,
  SearchResult,
  SignUpData,
} from "../../types";
import { markSystemInitialized } from "../commons/authSession";
import type { CrmDataProvider } from "../types";
import { getIsInitialized } from "./authProvider";
import { searchDealCategories } from "./searchDealCategories";
import { uploadIfNew, withUploadedNoteFiles } from "./storage";
import { loadMyPermissions, tenantsWithPermission } from "./permissions";
import { getSupabaseClient } from "./supabase";

/**
 * Atomic CRM's "companies" are stored in the "organizations" table; the
 * "companies" table holds the three group entities. List and detail reads go
 * through the security_invoker summary views, which add the computed columns
 * (nb_tasks, nb_contacts, email_fts...) the screens filter and display on.
 */
const WRITE_TABLE: Record<string, string> = { companies: "organizations" };
const READ_VIEW: Record<string, string> = {
  companies: "companies_summary",
  contacts: "contacts_summary",
};

const writeTable = (resource: string): string =>
  WRITE_TABLE[resource] ?? resource;
const readView = (resource: string): string =>
  READ_VIEW[resource] ?? writeTable(resource);

type SupabaseProviderOptions = Parameters<typeof supabaseDataProvider>[0];

const getBaseDataProvider = (): DataProvider =>
  supabaseDataProvider({
    instanceUrl: import.meta.env.VITE_SUPABASE_URL,
    apiKey: import.meta.env.VITE_SB_PUBLISHABLE_KEY,
    supabaseClient: getSupabaseClient(),
    // PostgRestSortOrder is a const enum that is not exported to us.
    sortOrder:
      "asc,desc.nullslast" as unknown as SupabaseProviderOptions["sortOrder"],
  });

/** Reads the `{ message }` body an Edge Function sends with an error status. */
const readFunctionError = async (
  error: unknown,
  fallback: string,
): Promise<Error> => {
  const context =
    typeof error === "object" && error !== null && "context" in error
      ? (error as { context: unknown }).context
      : undefined;
  if (context instanceof Response) {
    const payload: unknown = await context
      .clone()
      .json()
      .catch(() => null);
    if (
      payload !== null &&
      typeof payload === "object" &&
      "message" in payload &&
      typeof payload.message === "string"
    ) {
      return Object.assign(new Error(payload.message), {
        status: context.status,
      });
    }
  }
  return new Error(fallback);
};

const invokeFunction = async <T>(
  name: string,
  method: "POST" | "PATCH",
  body: Record<string, unknown>,
  fallbackMessage: string,
): Promise<T> => {
  const { data, error } = await getSupabaseClient().functions.invoke<T>(name, {
    method,
    body,
  });
  if (error || data == null) {
    console.error(`${name}.error`, error);
    throw await readFunctionError(error, fallbackMessage);
  }
  return data;
};

type ActivityRow = Record<string, unknown> & {
  contact_note?: unknown;
  deal_note?: unknown;
};

const getDataProviderWithCustomMethods = (): CrmDataProvider => {
  const base = getBaseDataProvider();

  const afterMutation = async <R>(resource: string, result: R): Promise<R> => {
    broadcastCrmMutation(resource);
    return result;
  };

  return {
    ...base,
    getList: async (resource, params) => {
      const result = await base.getList(readView(resource), params);
      if (resource !== "activity_log") return result;
      // Rename the view's snake_case note columns to the Activity type.
      return {
        ...result,
        data: result.data.map(
          ({ contact_note, deal_note, ...row }: ActivityRow) => ({
            ...row,
            contactNote: contact_note ?? undefined,
            dealNote: deal_note ?? undefined,
          }),
        ),
      };
    },
    getOne: (resource, params) => base.getOne(readView(resource), params),
    getMany: (resource, params) => base.getMany(writeTable(resource), params),
    getManyReference: (resource, params) =>
      base.getManyReference(writeTable(resource), params),
    getCreatableTenantIds: async (resource) => {
      const { data } = await getSupabaseClient().auth.getSession();
      const userId = data.session?.user.id;
      if (!userId) return [];
      return tenantsWithPermission(
        await loadMyPermissions(userId),
        `${resource}.create`,
      );
    },
    create: async (resource, params) =>
      afterMutation(resource, await base.create(writeTable(resource), params)),
    update: async (resource, params) =>
      afterMutation(resource, await base.update(writeTable(resource), params)),
    updateMany: async (resource, params) =>
      afterMutation(
        resource,
        await base.updateMany(writeTable(resource), params),
      ),
    delete: async (resource, params) =>
      afterMutation(resource, await base.delete(writeTable(resource), params)),
    deleteMany: async (resource, params) =>
      afterMutation(
        resource,
        await base.deleteMany(writeTable(resource), params),
      ),

    async signUp({ email, password, first_name, last_name }: SignUpData) {
      const response = await getSupabaseClient().auth.signUp({
        email,
        password,
        options: { data: { first_name, last_name } },
      });
      if (!response.data?.user || response.error) {
        console.error("signUp.error", response.error);
        throw new Error(response.error?.message || "Failed to create account");
      }
      markSystemInitialized();
      return { id: response.data.user.id, email, password };
    },

    async salesCreate(data: SalesFormData): Promise<Sale> {
      const result = await invokeFunction<{ data?: Sale }>(
        "users",
        "POST",
        {
          ...data,
          role_key: data.role_key || "sales",
          tenant_id: data.tenant_id || 1,
        },
        "Failed to create the user",
      );
      if (!result.data) {
        throw new Error("User invitation completed without a user record");
      }
      return result.data;
    },

    async salesUpdate(
      id: Identifier,
      data: Partial<Omit<SalesFormData, "password">>,
    ): Promise<Sale> {
      const {
        email,
        secondary_emails,
        first_name,
        last_name,
        administrator,
        avatar,
        disabled,
      } = data;
      const result = await invokeFunction<{ data?: Sale }>(
        "users",
        "PATCH",
        {
          sales_id: id,
          email,
          secondary_emails,
          first_name,
          last_name,
          administrator,
          disabled,
          avatar,
        },
        "Failed to update the user",
      );
      if (!result.data) throw new Error("Failed to update the user");
      return result.data;
    },

    async updatePassword(id: Identifier): Promise<true> {
      await invokeFunction<boolean>(
        "update_password",
        "PATCH",
        { sales_id: id },
        "Failed to update password",
      );
      return true;
    },

    async unarchiveDeal(deal: Deal) {
      const { data: deals } = await base.getList<Deal>("deals", {
        filter: { stage: deal.stage },
        pagination: { page: 1, perPage: 1000 },
        sort: { field: "index", order: "ASC" },
      });
      // Put the restored deal first in its column and renumber the others.
      const updatedDeals = deals.map((d, index) => ({
        ...d,
        index: d.id === deal.id ? 0 : index + 1,
        archived_at: d.id === deal.id ? null : d.archived_at,
      }));
      const results = await Promise.all(
        updatedDeals.map((updatedDeal) =>
          base.update("deals", {
            id: updatedDeal.id,
            data: updatedDeal,
            previousData: deals.find((d) => d.id === updatedDeal.id),
          }),
        ),
      );
      broadcastCrmMutation("deals");
      return results;
    },

    isInitialized: () => getIsInitialized(),

    async globalSearch(
      query: string,
      resources: readonly SearchResourceName[],
      limit: number,
    ): Promise<SearchResult[]> {
      const { data, error, status } = await getSupabaseClient().rpc(
        "global_search",
        { query, resources, max_results: limit },
      );
      if (error) {
        console.error("global_search.error", error);
        // The status lets authProvider.checkError log out an expired session.
        throw new HttpError("Failed to search", status, error);
      }
      return data ?? [];
    },

    async mergeContacts(sourceId: Identifier, targetId: Identifier) {
      const result = await invokeFunction<unknown>(
        "merge_contacts",
        "POST",
        { loserId: sourceId, winnerId: targetId },
        "Failed to merge contacts",
      );
      broadcastCrmMutation("contacts");
      return result;
    },

    async getConfiguration(): Promise<ConfigurationContextValue> {
      const { data } = await base.getOne("configuration", { id: 1 });
      return (data?.config as ConfigurationContextValue) ?? {};
    },

    async updateConfiguration(
      config: ConfigurationContextValue,
    ): Promise<ConfigurationContextValue> {
      const { data } = await base.update("configuration", {
        id: 1,
        data: { config },
        previousData: { id: 1 },
      });
      return data.config as ConfigurationContextValue;
    },
  };
};

/** Turns a `q` search into an OR of ilike filters PostgREST understands. */
export const applyFullTextSearch =
  (columns: string[]) =>
  (params: GetListParams): GetListParams => {
    if (!params.filter?.q) return params;
    const { q, ...filter } = params.filter;
    const searchColumn = (column: string) =>
      column === "email" || column === "phone" ? `${column}_fts` : column;
    return {
      ...params,
      filter: {
        ...filter,
        "@or": Object.fromEntries(
          columns.map((column) => [`${searchColumn(column)}@ilike`, q]),
        ),
      },
    };
  };

const processConfigLogo = async (logo: unknown): Promise<string> => {
  if (typeof logo === "string") return logo;
  const uploaded = await uploadIfNew(logo as Partial<RAFile> | undefined);
  return uploaded?.src ?? "";
};

const lifecycleCallbacks: ResourceCallbacks[] = [
  {
    resource: "configuration",
    beforeUpdate: async (params) => {
      const config = params.data.config;
      if (!config) return params;
      return {
        ...params,
        data: {
          ...params.data,
          config: {
            ...config,
            lightModeLogo: await processConfigLogo(config.lightModeLogo),
            darkModeLogo: await processConfigLogo(config.darkModeLogo),
          },
        },
      };
    },
  },
  {
    resource: "contact_notes",
    beforeSave: (data: ContactNote) => withUploadedNoteFiles(data),
  },
  {
    resource: "deal_notes",
    beforeSave: (data: DealNote) => withUploadedNoteFiles(data),
  },
  {
    resource: "sales",
    beforeGetList: async (params) =>
      applyFullTextSearch(["first_name", "last_name"])(params),
    beforeSave: async (data: Sale) =>
      data.avatar ? { ...data, avatar: await uploadIfNew(data.avatar) } : data,
  },
  {
    resource: "contacts",
    beforeGetList: async (params) =>
      applyFullTextSearch([
        "first_name",
        "last_name",
        "company_name",
        "title",
        "email",
        "phone",
        "background",
      ])(params),
  },
  {
    resource: "contacts_summary",
    beforeGetList: async (params) =>
      applyFullTextSearch(["first_name", "last_name"])(params),
  },
  {
    resource: "companies",
    beforeGetList: async (params) =>
      applyFullTextSearch([
        "name",
        "phone_number",
        "website",
        "zipcode",
        "city",
        "state_abbr",
      ])(params),
    beforeCreate: async (params) => ({
      ...params,
      data: {
        created_at: new Date().toISOString(),
        ...params.data,
        logo: await uploadIfNew(params.data.logo),
      },
    }),
    beforeUpdate: async (params) => ({
      ...params,
      data: { ...params.data, logo: await uploadIfNew(params.data.logo) },
    }),
  },
  {
    resource: "deals",
    beforeGetList: async (params, dataProvider) =>
      searchDealCategories(
        applyFullTextSearch(["name", "description"])(params),
        params.filter?.q,
        dataProvider,
      ),
  },
];

export const getDataProvider = (): CrmDataProvider => {
  if (import.meta.env.VITE_SUPABASE_URL === undefined) {
    throw new Error("Please set the VITE_SUPABASE_URL environment variable");
  }
  if (import.meta.env.VITE_SB_PUBLISHABLE_KEY === undefined) {
    throw new Error(
      "Please set the VITE_SB_PUBLISHABLE_KEY environment variable",
    );
  }
  return withLifecycleCallbacks(
    getDataProviderWithCustomMethods(),
    lifecycleCallbacks,
  ) as CrmDataProvider;
};
