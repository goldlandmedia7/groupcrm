import type { FileFolder } from "./filesApi";

type TreeFolder = Pick<FileFolder, "id" | "parent_id" | "name" | "sort_order">;

/** Folders directly inside parentId (null: the top level), in display order. */
export function childFolders<T extends TreeFolder>(
  folders: readonly T[],
  parentId: number | null,
): T[] {
  return folders
    .filter((folder) => folder.parent_id === parentId)
    .sort(
      (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
    );
}

/** The chain of folders from the top level down to folderId (empty at the top). */
export function folderPath<T extends TreeFolder>(
  folders: readonly T[],
  folderId: number | null,
): T[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: T[] = [];
  const seen = new Set<number>();
  let current = folderId == null ? undefined : byId.get(folderId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current =
      current.parent_id == null ? undefined : byId.get(current.parent_id);
  }
  return path;
}

export interface FolderOption {
  id: number | null;
  label: string;
}

/** Every folder as an indented choice, for "Move to", top level first. */
export function folderOptions(
  folders: readonly TreeFolder[],
  topLabel: string,
): FolderOption[] {
  const options: FolderOption[] = [{ id: null, label: topLabel }];
  const walk = (parentId: number | null, depth: number, seen: Set<number>) => {
    for (const folder of childFolders(folders, parentId)) {
      if (seen.has(folder.id)) continue;
      seen.add(folder.id);
      options.push({
        id: folder.id,
        label: `${"\u2003".repeat(depth)}${folder.name}`,
      });
      walk(folder.id, depth + 1, seen);
    }
  };
  walk(null, 1, new Set());
  return options;
}
