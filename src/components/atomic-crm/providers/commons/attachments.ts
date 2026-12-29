export const ATTACHMENTS_BUCKET =
  import.meta.env.VITE_ATTACHMENTS_BUCKET || "attachments";

/** Private: a file opens only for people who can read a note that uses it. */
export const NOTE_FILES_BUCKET = "note-files";
