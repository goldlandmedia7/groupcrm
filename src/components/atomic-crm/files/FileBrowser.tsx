import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotify } from "ra-core";
import {
  ChevronRight,
  CloudUpload,
  FolderPlus,
  HardDrive,
  Loader2,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { errorMessage } from "../misc/validation/formErrors";
import {
  ALLOWED_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  canChangeFiles,
  createFolder,
  deleteFolder,
  ensureProjectFolders,
  formatBytes,
  getFileLink,
  listFiles,
  listFolders,
  moveFile,
  renameFile,
  renameFolder,
  restoreFile,
  trashFile,
  type CrmFile,
  type DriveScope,
  type FileFolder,
} from "./filesApi";
import { childFolders, folderOptions, folderPath } from "./fileTree";
import { FileTable, type FileActions } from "./FileTable";
import { MoveDialog, NameDialog } from "./FileDialogs";
import { useUploads } from "./useUploads";

interface FileBrowserProps {
  scope: DriveScope;
  /** Shown as the first breadcrumb, e.g. "Project files" or "Company Drive". */
  rootLabel: string;
}

type Dialog =
  | { kind: "new-folder" }
  | { kind: "rename-folder"; folder: FileFolder }
  | { kind: "rename-file"; file: CrmFile }
  | { kind: "move"; file: CrmFile };

const ACCEPT = ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(",");

export function FileBrowser({ scope, rootLabel }: FileBrowserProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [isTrash, setIsTrash] = useState(false);
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const scopeKey = useMemo(
    () => ["files", scope.tenantId, scope.projectId] as const,
    [scope.tenantId, scope.projectId],
  );

  const canManageQuery = useQuery({
    queryKey: [...scopeKey, "can-manage"],
    queryFn: () => canChangeFiles(scope),
  });
  const canManage = canManageQuery.data === true;

  const foldersQuery = useQuery({
    queryKey: [...scopeKey, "folders"],
    queryFn: () => listFolders(scope),
  });
  const filesQuery = useQuery({
    queryKey: [...scopeKey, "list", isTrash ? "trash" : folderId],
    queryFn: () => listFiles(scope, folderId, isTrash),
  });

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: scopeKey }),
    [queryClient, scopeKey],
  );

  // A project gets its standard folders the first time someone who may
  // change its files opens them.
  const folders = useMemo(() => foldersQuery.data ?? [], [foldersQuery.data]);
  const needsStandardFolders =
    scope.projectId != null &&
    canManage &&
    foldersQuery.isSuccess &&
    folders.length === 0;
  useEffect(() => {
    if (!needsStandardFolders || scope.projectId == null) return;
    ensureProjectFolders(scope.projectId)
      .then(refresh)
      .catch((cause) =>
        notify(errorMessage(cause, "Could not create the project folders."), {
          type: "error",
        }),
      );
  }, [needsStandardFolders, scope.projectId, refresh, notify]);

  const { items: uploads, upload, clearFinished } = useUploads(scope, refresh);

  const path = folderPath(folders, folderId);
  const query = search.trim().toLowerCase();
  const matches = (name: string) =>
    !query || name.toLowerCase().includes(query);
  const visibleFolders = isTrash
    ? []
    : childFolders(folders, folderId).filter((folder) => matches(folder.name));
  const visibleFiles = (filesQuery.data ?? []).filter((file) =>
    matches(file.name),
  );

  const run = async (action: () => Promise<void>, success: string) => {
    try {
      await action();
      notify(success, { type: "success" });
      await refresh();
    } catch (cause) {
      notify(errorMessage(cause, "That did not work. Try again."), {
        type: "error",
      });
    }
  };

  const open = async (file: CrmFile, mode: "view" | "download") => {
    // Opened before the request so the browser does not block the new tab.
    const tab = mode === "view" ? window.open("about:blank", "_blank") : null;
    try {
      const link = await getFileLink(file.id, mode);
      if (tab && link.inline) {
        tab.opener = null;
        tab.location.href = link.url;
        return;
      }
      tab?.close();
      const anchor = document.createElement("a");
      anchor.href = link.url;
      anchor.rel = "noopener";
      anchor.click();
    } catch (cause) {
      tab?.close();
      notify(errorMessage(cause, "The file could not be opened."), {
        type: "error",
      });
    }
  };

  const actions: FileActions = {
    openFolder: (folder) => {
      setFolderId(folder.id);
      setSearch("");
    },
    renameFolder: (folder) => setDialog({ kind: "rename-folder", folder }),
    deleteFolder: (folder) =>
      void run(() => deleteFolder(folder.id), `Folder ${folder.name} deleted`),
    open: (file, mode) => void open(file, mode),
    rename: (file) => setDialog({ kind: "rename-file", file }),
    move: (file) => setDialog({ kind: "move", file }),
    trash: (file) =>
      void run(() => trashFile(file.id), `${file.name} moved to the trash`),
    restore: (file) =>
      void run(() => restoreFile(file.id), `${file.name} restored`),
  };

  const startUpload = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    void upload(Array.from(list), folderId);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    if (canManage && !isTrash) startUpload(event.dataTransfer.files);
  };

  const isLoading = foldersQuery.isPending || filesQuery.isPending;
  const loadError = foldersQuery.error ?? filesQuery.error;

  return (
    <section
      className="space-y-4"
      onDragOver={(event) => {
        if (!canManage || isTrash) return;
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setIsDragging(false);
      }}
      onDrop={onDrop}
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <nav
          aria-label="Folder"
          className="flex min-w-0 flex-wrap items-center gap-1 text-sm"
        >
          <button
            type="button"
            onClick={() => {
              setIsTrash(false);
              setFolderId(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 font-semibold hover:bg-muted"
          >
            <HardDrive className="size-4 text-primary" />
            {rootLabel}
          </button>
          {isTrash ? (
            <Crumb label="Trash" />
          ) : (
            path.map((folder, index) => (
              <Crumb
                key={folder.id}
                label={folder.name}
                onClick={
                  index < path.length - 1
                    ? () => setFolderId(folder.id)
                    : undefined
                }
              />
            ))
          )}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search this folder"
              aria-label="Search this folder"
              className="h-9 w-48 pl-8"
            />
          </div>
          {canManage && (
            <Button
              type="button"
              variant={isTrash ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setIsTrash((value) => !value);
                setSearch("");
              }}
            >
              <Trash2 className="size-4" /> Trash
            </Button>
          )}
          {canManage && !isTrash && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDialog({ kind: "new-folder" })}
              >
                <FolderPlus className="size-4" /> New folder
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => inputRef.current?.click()}
              >
                <CloudUpload className="size-4" /> Upload
              </Button>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={ACCEPT}
                className="hidden"
                aria-label="Choose files to upload"
                onChange={(event) => {
                  startUpload(event.target.files);
                  event.target.value = "";
                }}
              />
            </>
          )}
        </div>
      </div>

      {uploads.length > 0 && (
        <UploadList items={uploads} onClear={clearFinished} />
      )}

      <div
        className={cn(
          "relative rounded-xl transition-shadow",
          isDragging &&
            "ring-2 ring-primary ring-offset-2 ring-offset-background",
        )}
      >
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border p-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading files…
          </div>
        ) : loadError ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
          >
            {errorMessage(loadError, "The files could not be loaded.")}
          </p>
        ) : visibleFolders.length === 0 && visibleFiles.length === 0 ? (
          <EmptyState
            isTrash={isTrash}
            canManage={canManage}
            hasSearch={!!query}
          />
        ) : (
          <FileTable
            folders={visibleFolders}
            files={visibleFiles}
            canManage={canManage}
            isTrash={isTrash}
            actions={actions}
          />
        )}
        {isDragging && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-primary/10 text-sm font-semibold text-primary backdrop-blur-[1px]">
            Drop files to upload them here
          </div>
        )}
      </div>

      {canManage && !isTrash && (
        <p className="text-xs text-muted-foreground">
          PDF, Office, images, drawings (DWG, DXF), ZIP and email files up to{" "}
          {formatBytes(MAX_UPLOAD_BYTES)} each. Drag files here or use Upload.
        </p>
      )}

      {dialog?.kind === "new-folder" && (
        <NameDialog
          id="folder-new"
          title="New folder"
          label="Folder name"
          submitLabel="Create folder"
          maxLength={120}
          onSubmit={async (name) => {
            await createFolder(scope, folderId, name);
            await refresh();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "rename-folder" && (
        <NameDialog
          id="folder-rename"
          title="Rename folder"
          label="Folder name"
          initialName={dialog.folder.name}
          submitLabel="Rename"
          maxLength={120}
          onSubmit={async (name) => {
            await renameFolder(dialog.folder.id, name);
            await refresh();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "rename-file" && (
        <NameDialog
          id="file-rename"
          title="Rename file"
          label="File name"
          initialName={dialog.file.name}
          submitLabel="Rename"
          maxLength={200}
          onSubmit={async (name) => {
            await renameFile(dialog.file.id, name);
            await refresh();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "move" && (
        <MoveDialog
          fileName={dialog.file.name}
          options={folderOptions(folders, rootLabel)}
          currentFolderId={dialog.file.folder_id}
          onMove={async (target) => {
            await moveFile(dialog.file.id, target);
            await refresh();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}

function Crumb({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="truncate rounded-md px-1.5 py-1 hover:bg-muted"
        >
          {label}
        </button>
      ) : (
        <span
          aria-current="page"
          className="truncate px-1.5 py-1 font-semibold"
        >
          {label}
        </span>
      )}
    </>
  );
}

function EmptyState({
  isTrash,
  canManage,
  hasSearch,
}: {
  isTrash: boolean;
  canManage: boolean;
  hasSearch: boolean;
}) {
  const text = hasSearch
    ? "Nothing in this folder matches your search."
    : isTrash
      ? "The trash is empty."
      : canManage
        ? "This folder is empty. Drag files here or use Upload."
        : "This folder is empty.";
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
      <CloudUpload className="size-8 text-muted-foreground/60" />
      {text}
    </div>
  );
}

function UploadList({
  items,
  onClear,
}: {
  items: ReturnType<typeof useUploads>["items"];
  onClear: () => void;
}) {
  const busy = items.some((item) => item.state === "uploading");
  return (
    <div
      className="space-y-2 rounded-xl border border-border/60 bg-muted/20 p-3"
      aria-live="polite"
    >
      <div className="flex items-center justify-between text-xs font-semibold">
        <span>{busy ? "Uploading…" : "Uploads finished"}</span>
        {!busy && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={onClear}
            aria-label="Clear the upload list"
          >
            <X className="size-4" />
          </Button>
        )}
      </div>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.key} className="space-y-1 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate">{item.name}</span>
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  item.state === "failed"
                    ? "text-destructive"
                    : "text-muted-foreground",
                )}
              >
                {item.state === "failed"
                  ? "Failed"
                  : item.state === "done"
                    ? "Done"
                    : `${Math.round(item.progress * 100)}%`}
              </span>
            </div>
            {item.state === "uploading" && (
              <Progress value={item.progress * 100} className="h-1" />
            )}
            {item.error && <p className="text-destructive">{item.error}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
