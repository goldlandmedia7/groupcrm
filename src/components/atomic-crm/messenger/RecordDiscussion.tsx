import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNotify, type Identifier } from "ra-core";
import { useNavigate } from "react-router";
import { MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import {
  fetchRecordDiscussion,
  openRecordDiscussion,
  recordDiscussionQueryKey,
  type DiscussionRecordType,
} from "./recordDiscussionApi";
import { LinesSkeleton } from "../misc/Skeletons";

interface RecordDiscussionProps {
  recordType: DiscussionRecordType;
  recordId: Identifier;
}

const NOUN: Record<DiscussionRecordType, string> = {
  deal: "lead",
  project: "project",
};

/** Opens (or starts) the record's discussion in Messenger. */
function useOpenDiscussion({ recordType, recordId }: RecordDiscussionProps) {
  const navigate = useNavigate();
  const notify = useNotify();
  const [isOpening, setIsOpening] = useState(false);
  const open = async () => {
    if (isOpening) return;
    setIsOpening(true);
    try {
      const conversationId = await openRecordDiscussion(recordType, recordId);
      navigate(`/messages?c=${conversationId}`);
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not open the discussion",
        { type: "error" },
      );
    } finally {
      setIsOpening(false);
    }
  };
  return { open, isOpening };
}

/** "Discuss" button for a lead or project page header. */
export function RecordDiscussionButton(props: RecordDiscussionProps) {
  const { open, isOpening } = useOpenDiscussion(props);
  if (!isSupabaseBackendAvailable()) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => void open()}
      disabled={isOpening}
      className="h-9 gap-1.5"
      title={`Discuss this ${NOUN[props.recordType]} with the team in Messenger`}
    >
      <MessagesSquare className="size-4" aria-hidden="true" />
      {isOpening ? "Opening…" : "Discuss"}
    </Button>
  );
}

const timeLabel = (iso: string) =>
  new Date(iso).toLocaleString("en-AE", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * The latest messages of the record's discussion, like a timeline entry, with
 * a way into the full chat.
 */
export function RecordDiscussionPanel({
  className,
  ...props
}: RecordDiscussionProps & { className?: string }) {
  const { open, isOpening } = useOpenDiscussion(props);
  const isEnabled = isSupabaseBackendAvailable();
  const { data, isPending, isError } = useQuery({
    queryKey: recordDiscussionQueryKey(props.recordType, props.recordId),
    queryFn: () => fetchRecordDiscussion(props.recordType, props.recordId),
    enabled: isEnabled,
    meta: { persist: false },
  });
  if (!isEnabled) return null;

  const noun = NOUN[props.recordType];
  const messages = data?.latestMessages ?? [];
  const isMember = data?.latestMessages != null;

  return (
    <section
      aria-labelledby={`discussion-${props.recordType}-${props.recordId}`}
      className={cn("rounded-lg border bg-card p-4 text-sm", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <h3
          id={`discussion-${props.recordType}-${props.recordId}`}
          className="flex items-center gap-2 font-semibold"
        >
          <MessagesSquare
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          Discussion
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void open()}
          disabled={isOpening}
          className="h-9 sm:h-8"
        >
          {!data
            ? "Start discussion"
            : isMember
              ? "Open chat"
              : "Join discussion"}
        </Button>
      </div>

      <div className="mt-2 text-xs text-muted-foreground">
        {isPending ? (
          <LinesSkeleton label="Loading discussion" lines={2} />
        ) : isError ? (
          <p>The discussion could not be loaded.</p>
        ) : !data ? (
          <p>
            No discussion yet. Start one to talk about this {noun} with the
            team; everyone on it is notified of new messages.
          </p>
        ) : !isMember ? (
          <p>Join to read and reply. You will be notified of new messages.</p>
        ) : messages.length === 0 ? (
          <p>No messages yet.</p>
        ) : (
          <ul className="space-y-2">
            {messages.map((message) => (
              <li key={message.id} className="flex gap-2">
                <span className="shrink-0 tabular-nums">
                  {timeLabel(message.created_at)}
                </span>
                <span className="min-w-0 text-foreground">
                  <span className="font-medium">
                    {message.sender_name || "Team member"}:
                  </span>{" "}
                  <span className="break-words">
                    {message.deleted_at
                      ? "This message was deleted"
                      : message.body || "Attachment"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
