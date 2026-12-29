import {
  Fragment,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import { ArrowDown, ArrowRight, FolderKanban, SmilePlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Message } from "../types";
import { MessageListSkeleton } from "../misc/Skeletons";
import { MessageReactions, ReactionBar } from "./MessageReactions";
import type { MessageAttachment } from "./chatFiles";
import { MessageAttachments } from "./MessageAttachments";
import {
  MessageMenu,
  QuotedMessage,
  type MessageMenuActions,
} from "./MessageMenu";
import { memberInitials } from "./directMessages";
import {
  buildThread,
  dayLabel,
  linkifyText,
  messageTime,
  type ThreadItem,
} from "./messageFormat";

/** Closer than this to the bottom counts as "reading the latest". */
const NEAR_BOTTOM_PX = 120;

interface MessageThreadProps extends MessageMenuActions {
  conversationId: number;
  messages: Message[];
  isLoading: boolean;
  authUserId?: string;
  emptyState: ReactNode;
  onToggleReaction: (messageId: number, key: string) => void;
  onRetry: (message: Message) => void;
  onOpenAttachment: (attachment: MessageAttachment) => void;
}

export const MessageThread = ({
  conversationId,
  messages,
  isLoading,
  authUserId,
  emptyState,
  onToggleReaction,
  onRetry,
  onOpenAttachment,
  onReply,
  onEdit,
  onDelete,
}: MessageThreadProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const seenRef = useRef<{ conversationId: number | null; count: number }>({
    conversationId: null,
    count: 0,
  });
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);
  // Tapped message: shows its reaction bar on touch screens.
  const [activeId, setActiveId] = useState<number | null>(null);

  const items = useMemo(
    () => buildThread(messages, authUserId),
    [messages, authUserId],
  );

  const byId = useMemo(
    () => new Map(messages.map((message) => [message.id, message])),
    [messages],
  );
  // Choosing an action closes the tapped message's bar.
  const closing = (action: (message: Message) => void) => (m: Message) => {
    setActiveId(null);
    action(m);
  };

  const scrollToBottom = (behavior: ScrollBehavior) => {
    const el = containerRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior });
  };

  // Opening a chat shows its latest message. New messages scroll into view
  // only when the reader is already at the bottom (or sent them); otherwise
  // a button offers to jump down, so reading history is not interrupted.
  useLayoutEffect(() => {
    const seen = seenRef.current;
    const count = messages.length;
    if (seen.conversationId !== conversationId || seen.count === 0) {
      seenRef.current = { conversationId, count };
      isAtBottomRef.current = true;
      setIsAtBottom(true);
      setUnseen(0);
      scrollToBottom("auto");
      return;
    }
    const added = count - seen.count;
    seenRef.current = { conversationId, count };
    if (added <= 0) return;
    const last = messages[count - 1];
    const sentByMe =
      Boolean(authUserId) && String(last?.sender_id) === authUserId;
    if (isAtBottomRef.current || sentByMe) {
      scrollToBottom("smooth");
    } else {
      setUnseen((n) => n + added);
    }
  }, [messages, conversationId, authUserId]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const atBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    isAtBottomRef.current = atBottom;
    setIsAtBottom(atBottom);
    if (atBottom) setUnseen(0);
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        role="log"
        aria-label="Messages"
        className="flex-1 overflow-y-auto px-3 py-4 scrollbar-thin sm:px-5"
      >
        {isLoading && messages.length === 0 ? (
          <MessageListSkeleton />
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center space-y-2 p-8 text-center text-muted-foreground">
            {emptyState}
          </div>
        ) : (
          items.map((item) => (
            <Fragment key={item.message.id}>
              {item.startsDay && <DayDivider iso={item.message.created_at} />}
              <MessageRow
                item={item}
                authUserId={authUserId}
                isActive={activeId === item.message.id}
                onActivate={() =>
                  setActiveId((id) =>
                    id === item.message.id ? null : item.message.id,
                  )
                }
                onToggleReaction={(id, key) => {
                  setActiveId(null);
                  onToggleReaction(id, key);
                }}
                onRetry={onRetry}
                onOpenAttachment={onOpenAttachment}
                original={
                  item.message.reply_to
                    ? byId.get(item.message.reply_to)
                    : undefined
                }
                onReply={closing(onReply)}
                onEdit={closing(onEdit)}
                onDelete={closing(onDelete)}
              />
            </Fragment>
          ))
        )}
      </div>

      {!isAtBottom && messages.length > 0 && (
        <Button
          type="button"
          size="sm"
          variant={unseen > 0 ? "default" : "outline"}
          onClick={() => scrollToBottom("smooth")}
          className="absolute bottom-3 left-1/2 h-8 -translate-x-1/2 gap-1.5 rounded-full shadow-md"
        >
          <ArrowDown className="size-3.5" />
          {unseen > 0
            ? `${unseen} new message${unseen === 1 ? "" : "s"}`
            : "Jump to latest"}
        </Button>
      )}
    </div>
  );
};

const DayDivider = ({ iso }: { iso: string }) => (
  <div className="flex justify-center pb-1 pt-5">
    <span className="rounded-full border border-border/60 bg-card/95 px-3 py-1 text-[11px] font-semibold text-muted-foreground shadow-sm backdrop-blur-sm">
      {dayLabel(iso)}
    </span>
  </div>
);

interface MessageRowProps extends MessageMenuActions {
  item: ThreadItem;
  authUserId?: string;
  isActive: boolean;
  onActivate: () => void;
  onToggleReaction: (messageId: number, key: string) => void;
  onRetry: (message: Message) => void;
  onOpenAttachment: (attachment: MessageAttachment) => void;
  /** The message this one replies to, when it is loaded. */
  original?: Message;
}

const MessageRow = ({
  item,
  authUserId,
  isActive,
  onActivate,
  onToggleReaction,
  onRetry,
  onOpenAttachment,
  original,
  onReply,
  onEdit,
  onDelete,
}: MessageRowProps) => {
  const { message, startsGroup, isMine } = item;
  const name = message.sender_name || "Team member";
  const isSaved =
    !message.delivery_status || message.delivery_status === "sent";
  const fullTime = new Date(message.created_at).toLocaleString("en-AE", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div
      className={cn(
        "group flex gap-2.5",
        isMine ? "justify-end" : "justify-start",
        startsGroup ? "mt-4" : "mt-1",
      )}
    >
      {!isMine && (
        <div className="w-8 shrink-0" aria-hidden="true">
          {startsGroup && (
            <div className="flex size-8 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
              {memberInitials(name)}
            </div>
          )}
        </div>
      )}

      <div
        className={cn(
          "flex min-w-0 max-w-[85%] flex-col sm:max-w-[75%]",
          isMine ? "items-end" : "items-start",
        )}
      >
        {startsGroup && (
          <div
            className={cn(
              "mb-1 flex items-center gap-2 px-1 text-xs",
              isMine && "flex-row-reverse",
            )}
          >
            <span className="font-semibold text-foreground">
              {isMine ? "You" : name}
            </span>
            {!isMine && message.sender_role && (
              <span className="rounded bg-muted/70 px-1.5 py-px text-[10px] font-medium text-muted-foreground">
                {message.sender_role}
              </span>
            )}
            <time
              dateTime={message.created_at}
              title={fullTime}
              className="text-[11px] tabular-nums text-muted-foreground"
            >
              {messageTime(message.created_at)}
            </time>
          </div>
        )}

        <div className="relative max-w-full">
          {message.deleted_at && (
            <p className="rounded-2xl border border-dashed border-border/60 px-3.5 py-2 text-sm italic text-muted-foreground">
              This message was deleted
            </p>
          )}
          {message.body && (
            <div
              title={fullTime}
              onClick={onActivate}
              className={cn(
                "whitespace-pre-wrap break-words rounded-2xl border px-3.5 py-2 text-sm leading-relaxed text-foreground",
                isMine
                  ? "border-primary/25 bg-primary/12"
                  : "border-border/60 bg-muted/40",
                message.delivery_status === "pending" && "opacity-70",
              )}
            >
              {message.reply_to && <QuotedMessage original={original} />}
              <MessageText text={message.body} />
              {message.edited_at && (
                <span className="ml-1.5 text-[11px] text-muted-foreground">
                  Edited
                </span>
              )}
              {message.project_ref && message.project_id && (
                <Link
                  to={`/projects/${message.project_id}/show`}
                  className="mt-2 flex items-center justify-between gap-3 border-t border-border/50 pt-2 text-xs font-semibold text-primary hover:underline"
                >
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <FolderKanban className="size-3.5" />
                    {message.project_ref}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    Open project <ArrowRight className="size-3" />
                  </span>
                </Link>
              )}
            </div>
          )}

          {!message.body && message.reply_to && (
            <QuotedMessage original={original} />
          )}
          {/* A file has no text to tap, so touch screens get a button. */}
          {!message.body && message.attachments?.length > 0 && (
            <button
              type="button"
              aria-label="Reply or react"
              aria-expanded={isActive}
              onClick={onActivate}
              className="flex size-9 touch-manipulation items-center justify-center rounded-full text-muted-foreground hover:bg-muted md:size-7"
            >
              <SmilePlus className="size-4" />
            </button>
          )}

          {isSaved && !message.deleted_at && (
            <ReactionBar
              isMine={isMine}
              isActive={isActive}
              onReact={(key) => onToggleReaction(message.id, key)}
            >
              <MessageMenu
                message={message}
                isMine={isMine}
                onReply={onReply}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            </ReactionBar>
          )}
        </div>

        {message.attachments?.length > 0 && (
          <MessageAttachments
            attachments={message.attachments}
            onOpen={onOpenAttachment}
          />
        )}

        {message.delivery_status && message.delivery_status !== "sent" && (
          <div className="mt-1 flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
            <span
              className={cn(
                message.delivery_status === "failed" && "text-destructive",
              )}
            >
              {message.delivery_status === "pending" ? "Sending…" : "Not sent"}
            </span>
            {message.delivery_status === "failed" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[11px]"
                onClick={() => onRetry(message)}
              >
                Retry
              </Button>
            )}
          </div>
        )}

        {message.reactions && message.reactions.length > 0 && (
          <MessageReactions
            reactions={message.reactions}
            authUserId={authUserId}
            onReact={(key) => onToggleReaction(message.id, key)}
          />
        )}
      </div>
    </div>
  );
};

/** Message text with web addresses as links; never rendered as HTML. */
const MessageText = ({ text }: { text: string }) => (
  <>
    {linkifyText(text).map((part, index) =>
      part.kind === "link" ? (
        <a
          key={index}
          href={part.value}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="break-all font-medium text-primary underline underline-offset-2"
        >
          {part.value}
        </a>
      ) : (
        <Fragment key={index}>{part.value}</Fragment>
      ),
    )}
  </>
);
