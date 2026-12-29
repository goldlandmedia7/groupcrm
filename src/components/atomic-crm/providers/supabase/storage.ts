import type { RAFile } from "../../types";
import type { Identifier } from "ra-core";
import { ATTACHMENTS_BUCKET, NOTE_FILES_BUCKET } from "../commons/attachments";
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
  if (file.bucket === NOTE_FILES_BUCKET) return true;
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
 * Uploads a form file and returns a copy that points at the stored object.
 * Files that are already stored are returned unchanged. Note files, given with
 * their company, are stored privately; avatars and logos have public links.
 */
export const uploadToBucket = async (
  file: RAFile,
  noteTenantId?: Identifier,
): Promise<RAFile> => {
  if (await isAlreadyStored(file)) return file;

  const content = await readFileContent(file);
  if (content == null) {
    // The file cannot be downloaded from its src (for example it needs a
    // sign-in on another website). Keep it as is; the user can upload it again.
    return file;
  }

  const name = file.rawFile?.name ?? file.title ?? "attachment";
  const extension = name.includes(".") ? `.${name.split(".").pop()}` : "";
  const isNoteFile = noteTenantId != null;
  const prefix = isNoteFile ? `${noteTenantId}/` : getUploadPrefix();
  const filePath = `${prefix}${crypto.randomUUID()}${extension}`;
  const bucket = getSupabaseClient().storage.from(
    isNoteFile ? NOTE_FILES_BUCKET : ATTACHMENTS_BUCKET,
  );

  const { error: uploadError } = await bucket.upload(filePath, content);
  if (uploadError) {
    console.error("uploadError", uploadError);
    throw new Error("Failed to upload attachment");
  }

  const stored = {
    ...file,
    path: filePath,
    type: file.rawFile?.type ?? file.type,
  };
  return isNoteFile
    ? { ...stored, bucket: NOTE_FILES_BUCKET, src: filePath }
    : { ...stored, src: bucket.getPublicUrl(filePath).data.publicUrl };
};

type NoteWithFiles = {
  attachments?: RAFile[];
  contact_id?: Identifier;
  deal_id?: Identifier;
};

/** The company of the contact or deal a note is about. */
const getNoteTenantId = async (note: NoteWithFiles): Promise<Identifier> => {
  const [table, id] =
    note.contact_id != null
      ? ["contacts", note.contact_id]
      : ["deals", note.deal_id];
  const { data, error } = await getSupabaseClient()
    .from(table)
    .select("tenant_id")
    .eq("id", id)
    .single();
  if (error || data?.tenant_id == null) {
    throw new Error("The files could not be attached. Please try again.");
  }
  return data.tenant_id;
};

/** Stores a note's new files privately. */
export const withUploadedNoteFiles = async <T extends NoteWithFiles>(
  note: T,
): Promise<T> => {
  if (!note.attachments?.length) return note;
  const areStored = await Promise.all(note.attachments.map(isAlreadyStored));
  if (areStored.every(Boolean)) return note;
  const tenantId = await getNoteTenantId(note);
  const attachments = await Promise.all(
    note.attachments.map((file) => uploadToBucket(file, tenantId)),
  );
  return { ...note, attachments };
};

/** A link to a private note file that stops working after an hour. */
export const signNoteFile = async (path: string): Promise<string> => {
  const { data, error } = await getSupabaseClient()
    .storage.from(NOTE_FILES_BUCKET)
    .createSignedUrl(path, 3600);
  if (error) throw new Error("The file could not be opened.");
  return data.signedUrl;
};

/** Uploads a single logo / avatar field when it holds a freshly picked file. */
export const uploadIfNew = async <T extends Partial<RAFile> | undefined | null>(
  file: T,
): Promise<T | RAFile> =>
  file?.rawFile instanceof File ? uploadToBucket(file as RAFile) : file;
