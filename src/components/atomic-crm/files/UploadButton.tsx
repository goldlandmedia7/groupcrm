import { CloudUpload } from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import type { UploadItem } from "./useUploads";

/** Share of the current uploads sent so far (0 to 1), or null when idle. */
const uploadedShare = (items: readonly UploadItem[]): number | null => {
  if (!items.some((item) => item.state === "uploading")) return null;
  const sent = items.filter((item) => item.state !== "failed");
  return sent.reduce((sum, item) => sum + item.progress, 0) / sent.length;
};

/** The Upload button, which fills up while files are being sent. */
export function UploadButton({
  uploads,
  onClick,
}: {
  uploads: readonly UploadItem[];
  onClick: () => void;
}) {
  const share = uploadedShare(uploads);
  return (
    <Button
      type="button"
      size="sm"
      className="relative overflow-hidden"
      onClick={onClick}
    >
      {share !== null && (
        <span
          aria-hidden
          className="progress-fill absolute inset-0"
          style={{ "--progress": share } as CSSProperties}
        />
      )}
      <CloudUpload className="relative size-4" />
      <span className="relative">Upload</span>
      {share !== null && (
        <span className="relative min-w-[4ch] text-right tabular-nums">
          {Math.round(share * 100)}%
        </span>
      )}
    </Button>
  );
}
