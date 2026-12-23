import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, History } from "lucide-react";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { cn } from "@/lib/utils";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import {
  actorName,
  describeAction,
  describeChanges,
  type HistoryKind,
} from "./historyFormat";
import {
  HISTORY_LIMIT,
  listHistoryNames,
  listRecordHistory,
} from "./recordHistoryApi";

interface RecordHistoryProps {
  kind: HistoryKind;
  recordId: number;
}

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Who changed what on a record, newest first. */
export function RecordHistory({ kind, recordId }: RecordHistoryProps) {
  if (!isSupabaseBackendAvailable()) {
    return (
      <p className="text-sm text-muted-foreground">
        History needs the live backend and is not kept in demo data mode.
      </p>
    );
  }
  return <HistoryList kind={kind} recordId={recordId} />;
}

function HistoryList({ kind, recordId }: RecordHistoryProps) {
  const events = useQuery({
    queryKey: ["record-history", kind, recordId],
    queryFn: () => listRecordHistory(kind, recordId),
    meta: { persist: false },
  });
  const names = useQuery({
    queryKey: ["record-history-names"],
    queryFn: listHistoryNames,
    staleTime: 5 * 60_000,
    meta: { persist: false },
  });
  useRealtimeSync(() => {
    void events.refetch();
  });

  if (events.isPending) {
    return <p className="text-sm text-muted-foreground">Loading history…</p>;
  }
  if (events.isError) {
    return (
      <p className="text-sm text-destructive">
        Could not load the history. {events.error.message}
      </p>
    );
  }
  if (events.data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No changes recorded yet.</p>
    );
  }

  const nameMaps = names.data ?? {
    byUserId: new Map<string, string>(),
    bySalesId: new Map<number, string>(),
  };

  return (
    <div className="space-y-2">
      <ol className="space-y-4 border-s ps-4">
        {events.data.map((event) => {
          const lines = describeChanges(event.details.changes, nameMaps);
          return (
            <li key={event.id} className="relative text-sm">
              <span
                aria-hidden
                className="absolute -start-[21px] top-1.5 size-2 rounded-full bg-border ring-4 ring-background"
              />
              <p>
                <span className="font-medium">
                  {actorName(event, nameMaps)}
                </span>{" "}
                <span className="text-muted-foreground">
                  {describeAction(event, kind)}
                </span>
              </p>
              <time
                dateTime={event.created_at}
                className="text-xs text-muted-foreground"
              >
                {formatTime(event.created_at)}
              </time>
              {lines.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 text-xs">
                  {lines.map((line, index) => (
                    <li key={index} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      {events.data.length === HISTORY_LIMIT && (
        <p className="text-xs text-muted-foreground">
          Showing the latest {HISTORY_LIMIT} changes.
        </p>
      )}
    </div>
  );
}

/** A "History" heading that opens the record's history on demand. */
export function RecordHistoryToggle({
  kind,
  recordId,
  className,
}: RecordHistoryProps & { className?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <section className={cn("space-y-3", className)}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="flex w-full items-center justify-between gap-2 rounded-md text-sm font-semibold hover:text-foreground/80"
      >
        <span className="flex items-center gap-2">
          <History className="size-4" aria-hidden /> History
        </span>
        <ChevronDown
          aria-hidden
          className={cn("size-4 transition-transform", isOpen && "rotate-180")}
        />
      </button>
      {isOpen && <RecordHistory kind={kind} recordId={recordId} />}
    </section>
  );
}
