import { getSupabaseClient } from "../providers/supabase/supabase";
import { invokeEdgeFunction } from "../providers/supabase/invokeEdgeFunction";

/** Files need the real backend (storage); the demo data mode has none. */
export const isFilesBackendAvailable = (): boolean =>
  Boolean(
    import.meta.env.VITE_SUPABASE_URL &&
    import.meta.env.VITE_SB_PUBLISHABLE_KEY,
  );

/** Largest file the upload limit of the current plan accepts. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const ALLOWED_EXTENSIONS = [
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
  "ppt",
  "pptx",
  "txt",
  "rtf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "heic",
  "tif",
  "tiff",
  "dwg",
  "dxf",
  "dwf",
  "zip",
  "msg",
  "eml",
  "kmz",
] as const;

export interface DriveScope {
  tenantId: number;
  /** null: the company's Company Drive. */
  projectId: number | null;
}

export interface FileFolder {
  id: number;
  tenant_id: number;
  project_id: number | null;
  parent_id: number | null;
  name: string;
  sort_order: number;
  created_at: string;
}

export interface CrmFile {
  id: number;
  tenant_id: number;
  project_id: number | null;
  folder_id: number | null;
  name: string;
  extension: string;
  mime_type: string | null;
  size_bytes: number;
  status: "pending" | "ready";
  uploaded_by: string | null;
  created_at: string;
  deleted_at: string | null;
}

const supabase = () => getSupabaseClient();

const fail = (error: { message: string } | null): void => {
  if (error) throw new Error(error.message);
};

/** Every folder of the drive (they are few, so the tree is built in the browser). */
export async function listFolders(scope: DriveScope): Promise<FileFolder[]> {
  let query = supabase()
    .from("file_folders")
    .select(
      "id, tenant_id, project_id, parent_id, name, sort_order, created_at",
    )
    .eq("tenant_id", scope.tenantId);
  query =
    scope.projectId == null
      ? query.is("project_id", null)
      : query.eq("project_id", scope.projectId);
  const { data, error } = await query.order("sort_order").order("name");
  fail(error);
  return (data ?? []) as FileFolder[];
}

/** Files of one folder (null: top level), or of the trash. */
export async function listFiles(
  scope: DriveScope,
  folderId: number | null,
  trash = false,
): Promise<CrmFile[]> {
  let query = supabase()
    .from("files")
    .select(
      "id, tenant_id, project_id, folder_id, name, extension, mime_type, size_bytes, status, uploaded_by, created_at, deleted_at",
    )
    .eq("status", "ready")
    .eq("tenant_id", scope.tenantId);
  query =
    scope.projectId == null
      ? query.is("project_id", null)
      : query.eq("project_id", scope.projectId);
  if (trash) {
    query = query.not("deleted_at", "is", null);
  } else {
    query = query.is("deleted_at", null);
    query =
      folderId == null
        ? query.is("folder_id", null)
        : query.eq("folder_id", folderId);
  }
  const { data, error } = await query.order("name").limit(1000);
  fail(error);
  return (data ?? []) as CrmFile[];
}

/** Whether the signed-in user may change files here (same rule as the database). */
export async function canChangeFiles(scope: DriveScope): Promise<boolean> {
  const { data, error } = await supabase().rpc("crm_files_can", {
    _tenant_id: scope.tenantId,
    _project_id: scope.projectId,
    _write: true,
  });
  fail(error);
  return data === true;
}

export async function ensureProjectFolders(projectId: number): Promise<void> {
  const { error } = await supabase().rpc("crm_files_ensure_project_folders", {
    _project_id: projectId,
  });
  fail(error);
}

export async function createFolder(
  scope: DriveScope,
  parentId: number | null,
  name: string,
): Promise<void> {
  const { error } = await supabase().rpc("crm_folder_create", {
    _tenant_id: scope.tenantId,
    _project_id: scope.projectId,
    _parent_id: parentId,
    _name: name,
  });
  fail(error);
}

export async function renameFolder(
  folderId: number,
  name: string,
): Promise<void> {
  const { error } = await supabase().rpc("crm_folder_rename", {
    _folder_id: folderId,
    _name: name,
  });
  fail(error);
}

export async function deleteFolder(folderId: number): Promise<void> {
  const { error } = await supabase().rpc("crm_folder_delete", {
    _folder_id: folderId,
  });
  fail(error);
}

export async function renameFile(fileId: number, name: string): Promise<void> {
  const { error } = await supabase().rpc("crm_file_rename", {
    _file_id: fileId,
    _name: name,
  });
  fail(error);
}

export async function moveFile(
  fileId: number,
  folderId: number | null,
): Promise<void> {
  const { error } = await supabase().rpc("crm_file_move", {
    _file_id: fileId,
    _folder_id: folderId,
  });
  fail(error);
}

export async function trashFile(fileId: number): Promise<void> {
  const { error } = await supabase().rpc("crm_file_trash", {
    _file_id: fileId,
  });
  fail(error);
}

export async function restoreFile(fileId: number): Promise<void> {
  const { error } = await supabase().rpc("crm_file_restore", {
    _file_id: fileId,
  });
  fail(error);
}

export const fileExtension = (name: string): string =>
  /\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1]?.toLowerCase() ?? "";

/** Why a file cannot be uploaded, or null when it can. */
export function uploadProblem(
  file: Pick<File, "name" | "size">,
): string | null {
  const extension = fileExtension(file.name);
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(extension)) {
    return `${file.name}: this type of file cannot be stored.`;
  }
  if (file.size <= 0) return `${file.name} is empty.`;
  if (file.size > MAX_UPLOAD_BYTES) {
    return `${file.name} is larger than ${formatBytes(MAX_UPLOAD_BYTES)}.`;
  }
  return null;
}

/**
 * Uploads one file: the database hands out its storage path, the browser
 * sends the bytes there with progress, then the database marks it ready.
 */
export async function uploadFile(
  scope: DriveScope,
  folderId: number | null,
  file: File,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const client = supabase();
  const { data, error } = await client.rpc("crm_file_begin_upload", {
    _tenant_id: scope.tenantId,
    _project_id: scope.projectId,
    _folder_id: folderId,
    _name: file.name,
    _size_bytes: file.size,
    _mime_type: file.type || null,
  });
  fail(error);
  const started = (Array.isArray(data) ? data[0] : data) as
    { file_id: number; storage_path: string } | undefined;
  if (!started) throw new Error("The upload could not be started.");

  const { data: session } = await client.auth.getSession();
  const token = session.session?.access_token;
  if (!token)
    throw new Error("Your session has expired. Please sign in again.");

  await sendBytes(started.storage_path, file, token, onProgress);

  const { error: completeError } = await client.rpc(
    "crm_file_complete_upload",
    {
      _file_id: started.file_id,
    },
  );
  fail(completeError);
}

function sendBytes(
  path: string,
  file: File,
  token: string,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const url = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/crm-files/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.setRequestHeader("apikey", import.meta.env.VITE_SB_PUBLISHABLE_KEY);
    request.setRequestHeader("x-upsert", "false");
    if (file.type) request.setRequestHeader("Content-Type", file.type);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(1);
        resolve();
      } else if (request.status === 413) {
        reject(new Error(`${file.name} is larger than the upload limit.`));
      } else {
        reject(
          new Error(`${file.name} could not be uploaded (${request.status}).`),
        );
      }
    };
    request.onerror = () =>
      reject(
        new Error("The connection was lost during the upload. Try again."),
      );
    request.send(file);
  });
}

/** A short-lived link to the file; the download is recorded. */
export async function getFileLink(
  fileId: number,
  mode: "download" | "view",
): Promise<{ url: string; inline: boolean }> {
  return invokeEdgeFunction<{ url: string; inline: boolean }>("file-download", {
    file_id: fileId,
    mode,
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
