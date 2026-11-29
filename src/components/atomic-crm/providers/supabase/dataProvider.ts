import { supabaseDataProvider } from "ra-supabase-core";
import {
  HttpError,
  withLifecycleCallbacks,
  type DataProvider,
  type GetListParams,
  type Identifier,
  type ResourceCallbacks,
} from "ra-core";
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
import type { ConfigurationContextValue } from "../../root/ConfigurationContext";
import { ATTACHMENTS_BUCKET } from "../commons/attachments";
import { markSystemInitialized } from "../commons/authSession";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import { getIsInitialized } from "./authProvider";
import { searchDealCategories } from "./searchDealCategories";
import { getSupabaseClient } from "./supabase";

const getBaseDataProvider = () =>
  supabaseDataProvider({
    instanceUrl: import.meta.env.VITE_SUPABASE_URL,
    apiKey: import.meta.env.VITE_SB_PUBLISHABLE_KEY,
    supabaseClient: getSupabaseClient(),
    sortOrder: "asc,desc.nullslast" as any,
  });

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

const getBaseFilters = (resource: string, params: any) => {
  const filters: any = {};

  if (params.q) {
    const column = params.resource === "contacts" ? "first_name" : "name";
    filters[`${column}@contains`] = params.q;
  }

  return filters;
};

const getBaseSort = (params: any) => {
  const sort = {};

  if (params.sortBy) {
    sort[params.sortBy] = params.sortOrder;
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

export { getBaseDataProvider, getBaseFilters, getBaseSort, processCompanyLogo, processDealLogo, processDealImages, processUserAvatar, processFormFile };
export const getDataProvider = getBaseDataProvider;