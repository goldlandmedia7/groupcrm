// Pure helpers for the file-download Edge Function. No Deno or network APIs
// here so they can be unit-tested in Node.

/** Signed links are valid for this many seconds. */
export const SIGNED_URL_SECONDS = 300;

/** File types a browser may show inline; everything else is downloaded. */
const VIEWABLE_EXTENSIONS = new Set([
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "txt",
]);

export type DownloadMode = "download" | "view";

export type DownloadRequest =
  | { ok: true; fileId: number; mode: DownloadMode }
  | { ok: false; message: string };

/** Validates the JSON body `{ file_id, mode }`. */
export function parseDownloadRequest(body: unknown): DownloadRequest {
  if (typeof body !== "object" || body === null) {
    return { ok: false, message: "Send a JSON body with file_id." };
  }
  const { file_id: fileId, mode = "download" } = body as Record<
    string,
    unknown
  >;
  if (
    typeof fileId !== "number" ||
    !Number.isSafeInteger(fileId) ||
    fileId <= 0
  ) {
    return { ok: false, message: "file_id must be a positive whole number." };
  }
  if (mode !== "download" && mode !== "view") {
    return { ok: false, message: "mode must be download or view." };
  }
  return { ok: true, fileId, mode };
}

/**
 * Whether the link opens the file in the browser. Only safe, passive types
 * are shown inline; a view request for anything else becomes a download.
 */
export function opensInline(mode: DownloadMode, extension: string): boolean {
  return mode === "view" && VIEWABLE_EXTENSIONS.has(extension.toLowerCase());
}

/** The file name offered to the browser, without characters that break headers. */
export function downloadFileName(name: string): string {
  const cleaned = name
    .replace(/[\p{Cc}"\\/]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "download";
}
