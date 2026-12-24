import {
  Download,
  Eye,
  File as FileIcon,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  MoreHorizontal,
  DraftingCompass,
  Pencil,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatProjectDate } from "../projects/projectStatus";
import { formatBytes, type CrmFile, type FileFolder } from "./filesApi";

const ICONS: Record<string, LucideIcon> = {
  pdf: FileText,
  doc: FileText,
  docx: FileText,
  txt: FileText,
  rtf: FileText,
  msg: FileText,
  eml: FileText,
  xls: FileSpreadsheet,
  xlsx: FileSpreadsheet,
  csv: FileSpreadsheet,
  jpg: FileImage,
  jpeg: FileImage,
  png: FileImage,
  webp: FileImage,
  gif: FileImage,
  heic: FileImage,
  tif: FileImage,
  tiff: FileImage,
  dwg: DraftingCompass,
  dxf: DraftingCompass,
  dwf: DraftingCompass,
  zip: FileArchive,
};

/** Types the browser can show; others are downloaded. */
const VIEWABLE = new Set(["pdf", "jpg", "jpeg", "png", "webp", "gif", "txt"]);

export interface FileActions {
  openFolder: (folder: FileFolder) => void;
  renameFolder: (folder: FileFolder) => void;
  deleteFolder: (folder: FileFolder) => void;
  open: (file: CrmFile, mode: "view" | "download") => void;
  rename: (file: CrmFile) => void;
  move: (file: CrmFile) => void;
  trash: (file: CrmFile) => void;
  restore: (file: CrmFile) => void;
}

interface FileTableProps {
  folders: FileFolder[];
  files: CrmFile[];
  canManage: boolean;
  isTrash: boolean;
  actions: FileActions;
}

const ROW =
  "group flex items-center gap-3 border-b border-border/50 px-3 py-2.5 text-sm transition-colors last:border-b-0 hover:bg-muted/40";

export function FileTable({
  folders,
  files,
  canManage,
  isTrash,
  actions,
}: FileTableProps) {
  return (
    <ul
      aria-label="Files and folders"
      className="rounded-xl border border-border/60 bg-card"
    >
      {folders.map((folder) => (
        <li key={`folder-${folder.id}`} className={ROW}>
          <button
            type="button"
            onClick={() => actions.openFolder(folder)}
            className="flex min-w-0 flex-1 items-center gap-3 text-start"
          >
            <Folder className="size-5 shrink-0 fill-primary/20 text-primary" />
            <span className="truncate font-medium">{folder.name}</span>
          </button>
          {canManage && (
            <RowMenu label={`Actions for folder ${folder.name}`}>
              <DropdownMenuItem onClick={() => actions.renameFolder(folder)}>
                <Pencil /> Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => actions.deleteFolder(folder)}
              >
                <Trash2 /> Delete folder
              </DropdownMenuItem>
            </RowMenu>
          )}
        </li>
      ))}
      {files.map((file) => {
        const Icon = ICONS[file.extension] ?? FileIcon;
        const viewable = VIEWABLE.has(file.extension);
        return (
          <li key={`file-${file.id}`} className={ROW}>
            <button
              type="button"
              disabled={isTrash}
              onClick={() => actions.open(file, viewable ? "view" : "download")}
              title={viewable ? "Open" : "Download"}
              className="flex min-w-0 flex-1 items-center gap-3 text-start disabled:cursor-default"
            >
              <Icon className="size-5 shrink-0 text-muted-foreground" />
              <span className="truncate font-medium">{file.name}</span>
            </button>
            <span className="hidden w-20 shrink-0 text-end text-xs tabular-nums text-muted-foreground sm:block">
              {formatBytes(file.size_bytes)}
            </span>
            <span className="hidden w-28 shrink-0 text-end text-xs tabular-nums text-muted-foreground md:block">
              {formatProjectDate(isTrash ? file.deleted_at : file.created_at)}
            </span>
            {isTrash ? (
              canManage && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => actions.restore(file)}
                >
                  <RotateCcw className="size-4" /> Restore
                </Button>
              )
            ) : (
              <RowMenu label={`Actions for ${file.name}`}>
                {viewable && (
                  <DropdownMenuItem onClick={() => actions.open(file, "view")}>
                    <Eye /> Open
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={() => actions.open(file, "download")}
                >
                  <Download /> Download
                </DropdownMenuItem>
                {canManage && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => actions.rename(file)}>
                      <Pencil /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => actions.move(file)}>
                      <FolderInput /> Move to…
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => actions.trash(file)}
                    >
                      <Trash2 /> Move to trash
                    </DropdownMenuItem>
                  </>
                )}
              </RowMenu>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            aria-label={label}
          />
        }
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
