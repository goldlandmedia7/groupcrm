import { useCallback, useState } from "react";
import { type DriveScope, uploadFile, uploadProblem } from "./filesApi";
import { errorMessage } from "../misc/validation/formErrors";

export interface UploadItem {
  key: string;
  name: string;
  /** 0 to 1. */
  progress: number;
  state: "uploading" | "done" | "failed";
  error?: string;
}

/**
 * Uploads files one after another, keeping a visible list with progress.
 * Files that cannot be stored are reported without being sent.
 */
export function useUploads(scope: DriveScope, onUploaded: () => void) {
  const [items, setItems] = useState<UploadItem[]>([]);

  const patch = (key: string, change: Partial<UploadItem>) =>
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...change } : item)),
    );

  const upload = useCallback(
    async (files: readonly File[], folderId: number | null) => {
      const queued = files.map((file, index) => ({
        file,
        key: `${Date.now()}-${index}-${file.name}`,
        problem: uploadProblem(file),
      }));
      setItems((current) => [
        ...current.filter((item) => item.state === "uploading"),
        ...queued.map(({ file, key, problem }) => ({
          key,
          name: file.name,
          progress: 0,
          state: problem ? ("failed" as const) : ("uploading" as const),
          error: problem ?? undefined,
        })),
      ]);
      for (const { file, key, problem } of queued) {
        if (problem) continue;
        try {
          await uploadFile(scope, folderId, file, (progress) =>
            patch(key, { progress }),
          );
          patch(key, { state: "done", progress: 1 });
          onUploaded();
        } catch (cause) {
          patch(key, {
            state: "failed",
            error: errorMessage(cause, `${file.name} could not be uploaded.`),
          });
        }
      }
    },
    [scope, onUploaded],
  );

  const clearFinished = () =>
    setItems((current) => current.filter((item) => item.state === "uploading"));

  return { items, upload, clearFinished };
}
