import type { RAFile } from "../../types";
import { ATTACHMENTS_BUCKET } from "../commons/attachments";
import { getSupabaseClient } from "./supabase";

const ACTIVE_TENANT_STORAGE_KEY = "atomic-crm-active-tenant";

const getUploadPrefix = (): string => {
  const tenantId =
    typeof window !== "undefined"
      ? window.localStorage.getItem(ACTIVE_TENANT_STORAGE_KEY)
      : null;
  return tenantId && tenantId !== "group" ? `${tenantId}/` : "";
};

const isAlreadyStored = async (file: RAFile): Promise<boolean> => {
  if (file.src.startsWith("blob:") || file.src.startsWith("data:")) {
    return false;
  }
  if (!file.path) return false;
  // file.path is the full object path saved after the first upload.
  const { error } = await getSupabaseClient()
    .storage.from(ATTACHMENTS_BUCKET)
    .createSignedUrl(file.path, 60);
  return !error;
};

const readFileContent = async (file: RAFile): Promise<Blob | null> => {
  if (!file.src) return file.rawFile ?? null;
  try {
    const response = await fetch(file.src);
    return response.status === 200 ? await response.blob() : null;
  } catch {
    return null;
  }
};

/**
 * Uploads a form file to the attachments bucket and returns a copy that
 * points at the stored object. Files that are already stored are returned
 * unchanged.
 */
export const uploadToBucket = async (file: RAFile): Promise<RAFile> => {
  if (await isAlreadyStored(file)) return file;

  const content = await readFileContent(file);
  if (content == null) {
    // The file cannot be downloaded from its src (for example it needs a
    // sign-in on another website). Keep it as is; the user can upload it again.
    return file;
  }

  const name = file.rawFile?.name ?? file.title ?? "attachment";
  const extension = name.includes(".") ? `.${name.split(".").pop()}` : "";
  const filePath = `${getUploadPrefix()}${crypto.randomUUID()}${extension}`;
  const bucket = getSupabaseClient().storage.from(ATTACHMENTS_BUCKET);

  const { error: uploadError } = await bucket.upload(filePath, content);
  if (uploadError) {
    console.error("uploadError", uploadError);
    throw new Error("Failed to upload attachment");
  }

  const { data } = bucket.getPublicUrl(filePath);
  return {
    ...file,
    path: filePath,
    src: data.publicUrl,
    type: file.rawFile?.type ?? file.type,
  };
};

export const uploadAll = (
  files: RAFile[] | undefined,
): Promise<RAFile[] | undefined> =>
  files ? Promise.all(files.map(uploadToBucket)) : Promise.resolve(files);

/** Uploads a single logo / avatar field when it holds a freshly picked file. */
export const uploadIfNew = async <T extends Partial<RAFile> | undefined | null>(
  file: T,
): Promise<T | RAFile> =>
  file?.rawFile instanceof File ? uploadToBucket(file as RAFile) : file;
