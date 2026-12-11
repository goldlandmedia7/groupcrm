import { supabaseDataProvider } from "ra-supabase-core";
import type {
  RAFile,
  Sale,
  SalesFormData,
  SearchResourceName,
  SearchResult,
} from "../../types";
import { ATTACHMENTS_BUCKET } from "../commons/attachments";
import { getSupabaseClient } from "./supabase";

const getBaseDataProvider = () => {
  const baseProvider = supabaseDataProvider({
    instanceUrl: import.meta.env.VITE_SUPABASE_URL,
    apiKey: import.meta.env.VITE_SB_PUBLISHABLE_KEY,
    supabaseClient: getSupabaseClient(),
    sortOrder: "asc,desc.nullslast" as any,
  });

  return {
    ...baseProvider,
    getList: (resource: string, params: any) =>
      baseProvider.getList(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    getOne: (resource: string, params: any) =>
      baseProvider.getOne(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    getMany: (resource: string, params: any) =>
      baseProvider.getMany(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    getManyReference: (resource: string, params: any) =>
      baseProvider.getManyReference(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    create: (resource: string, params: any) =>
      baseProvider.create(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    update: (resource: string, params: any) =>
      baseProvider.update(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    updateMany: (resource: string, params: any) =>
      baseProvider.updateMany(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    delete: (resource: string, params: any) =>
      baseProvider.delete(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    deleteMany: (resource: string, params: any) =>
      baseProvider.deleteMany(
        resource === "companies" ? "organizations" : resource,
        params,
      ),
    globalSearch: async (
      query: string,
      resources: readonly SearchResourceName[],
      limit: number,
    ): Promise<SearchResult[]> => {
      const { data, error, status } = await getSupabaseClient().rpc(
        "global_search",
        { query, resources, max_results: limit },
      );
      if (error) throw Object.assign(new Error(error.message), { status });
      return data;
    },
    salesCreate: async (data: SalesFormData) => {
      const { data: result, error } =
        await getSupabaseClient().functions.invoke<{
          data: Sale;
        }>("users", {
          method: "POST",
          body: {
            ...data,
            role_key: data.role_key || "sales",
            tenant_id: data.tenant_id || 1,
          },
        });

      if (error) {
        const errorContext = "context" in error ? error.context : undefined;
        if (errorContext instanceof Response) {
          const payload: unknown = await errorContext
            .clone()
            .json()
            .catch(() => null);
          if (
            payload !== null &&
            typeof payload === "object" &&
            "message" in payload &&
            typeof payload.message === "string"
          ) {
            throw new Error(payload.message);
          }
        }
        throw error;
      }
      if (!result?.data) {
        throw new Error("User invitation completed without a user record");
      }
      return result.data;
    },
  };
};

const processCompanyLogo = async (params: any) => {
  const logo = params.data.logo;

  if (logo?.rawFile instanceof File) {
    await uploadToBucket(logo);
  }

  return {
    ...params,
    data: {
      ...params.data,
      logo,
    },
  };
};

const processDealLogo = async (params: any) => {
  const logo = params.data.logo;

  if (logo?.rawFile instanceof File) {
    await uploadToBucket(logo);
  }

  return {
    ...params,
    data: {
      ...params.data,
      logo,
    },
  };
};

const processDealImages = async (params: any) => {
  const logos = params.data.attachments;

  if (logos instanceof Array) {
    await Promise.all(logos.map((fi) => uploadToBucket(fi)));
  }

  return {
    ...params,
    data: {
      ...params.data,
      attachments: logos,
    },
  };
};

const processUserAvatar = async (params: any) => {
  const avatar = params.data.avatar;

  if (avatar?.rawFile instanceof File) {
    await uploadToBucket(avatar);
  }

  return {
    ...params,
    data: {
      ...params.data,
      avatar,
    },
  };
};

const getBaseFilters = (
  _resource: string,
  params: { q?: string; resource?: string },
) => {
  const filters: Record<string, string> = {};

  if (params.q) {
    const column = params.resource === "contacts" ? "first_name" : "name";
    filters[`${column}@contains`] = params.q;
  }

  return filters;
};

const getBaseSort = (params: { sortBy?: string; sortOrder?: string }) => {
  const sort: Record<string, string> = {};

  if (params.sortBy) {
    sort[params.sortBy] = params.sortOrder ?? "ASC";
  }

  return sort;
};

const uploadToBucket = async (fi: RAFile) => {
  const tenantId = localStorage.getItem("atomic-crm-active-tenant") || "group";
  const pathPrefix = tenantId !== "group" ? `${tenantId}/` : "";

  if (!fi.src.startsWith("blob:") && !fi.src.startsWith("data:")) {
    // Sign URL check if path exists in the bucket
    if (fi.path) {
      const { error } = await getSupabaseClient()
        .storage.from(ATTACHMENTS_BUCKET)
        .createSignedUrl(`${pathPrefix}${fi.path}`, 60);

      if (!error) {
        return fi;
      }
    }
  }

  const dataContent = fi.src
    ? await fetch(fi.src)
        .then((res) => {
          if (res.status !== 200) {
            return null;
          }
          return res.blob();
        })
        .catch(() => null)
    : fi.rawFile;

  if (dataContent == null) {
    // We weren't able to download the file from its src (e.g. user must be signed in on another website to access it)
    // or the file has no content (not probable)
    // In that case, just return it as is: when trying to download it, users should be redirected to the other website
    // and see they need to be uploaded the file back to the note.
    // It will then be their responsibility to upload the file back to the note.
    return fi;
  }

  const file = fi.rawFile;
  const fileParts = file.name.split(".");
  const fileExt = fileParts.length > 1 ? `.${file.name.split(".").pop()}` : "";
  const fileName = `${Math.random()}${fileExt}`;
  const filePath = `${pathPrefix}${fileName}`;
  const { error: uploadError } = await getSupabaseClient()
    .storage.from(ATTACHMENTS_BUCKET)
    .upload(filePath, dataContent);

  if (uploadError) {
    console.error("uploadError", uploadError);
    throw new Error("Failed to upload attachment");
  }

  const { data } = getSupabaseClient()
    .storage.from(ATTACHMENTS_BUCKET)
    .getPublicUrl(filePath);

  fi.path = filePath;
  fi.src = data.publicUrl;

  // save MIME type
  const mimeType = file.type;
  fi.type = mimeType;

  return fi;
};

const processFormFile = async (params: any) => {
  const file = params.data.attachments;

  if (file?.rawFile instanceof File) {
    await uploadToBucket(file);
  }

  return {
    ...params,
    data: {
      ...params.data,
      attachments: file,
    },
  };
};

export {
  getBaseDataProvider,
  getBaseFilters,
  getBaseSort,
  processCompanyLogo,
  processDealLogo,
  processDealImages,
  processUserAvatar,
  processFormFile,
};
export const getDataProvider = getBaseDataProvider;
