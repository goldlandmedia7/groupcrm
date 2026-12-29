import { useQuery } from "@tanstack/react-query";

import { NOTE_FILES_BUCKET } from "../providers/commons/attachments";
import { signNoteFile } from "../providers/supabase/storage";
import type { AttachmentNote } from "../types";

const LINK_REFRESH_MS = 45 * 60 * 1000;

/**
 * The address a note file opens at: a link renewed before it expires for private
 * files, the saved address for older ones. Undefined while the link is loading, or
 * when the file cannot be opened.
 */
export const useNoteFileUrl = (
  file: Partial<AttachmentNote> | undefined,
): string | undefined => {
  const isPrivate = file?.bucket === NOTE_FILES_BUCKET && Boolean(file.path);
  const { data } = useQuery({
    queryKey: ["note-file", file?.path],
    queryFn: () => signNoteFile(file?.path as string),
    enabled: isPrivate,
    staleTime: LINK_REFRESH_MS,
    refetchInterval: LINK_REFRESH_MS,
    // A link kept on the device would outlive its hour.
    gcTime: 0,
  });
  return isPrivate ? data : file?.src;
};
