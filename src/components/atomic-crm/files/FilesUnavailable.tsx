import { CloudOff } from "lucide-react";

export function FilesUnavailable() {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
      <CloudOff className="size-5 shrink-0" />
      Files need the live backend and are not available in the demo data mode.
    </div>
  );
}
