import {
  Fragment,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import {
  ArrowDown,
  ArrowRight,
  Check,
  FileText,
  FolderKanban,
  Heart,
  Star,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Message } from "../types";
import { MessageListSkeleton } from "../misc/Skeletons";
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

const REACTIONS: Array<{ key: string; label: string; icon: LucideIcon }> = [
  { key: "like", label: "Like", icon: ThumbsUp },
  { key: "check", label: "Done", icon: Check },
  { key: "star", label: "Important", icon: Star },
  { key: "love", label: "Love", icon: Heart },
];
const REACTION_COLORS: Record<string, string> = {
  like: "text-primary",
  check: "text-emerald-500",
  star: "text-amber-500",
  love: "text-rose-500",
};

export type MessageAttachment = Message["attachments"][number];

interface MessageThreadProps {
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
                onToggleReaction={onToggleReaction}
                onRetry={onRetry}
                onOpenAttachment={onOpenAttachment}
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

interface MessageRowProps {
  item: ThreadItem;
  authUserId?: string;
  isActive: boolean;
  onActivate: () => void;
  onToggleReaction: (messageId: number, key: string) => void;
  onRetry: (message: Message) => void;
  onOpenAttachment: (attachment: MessageAttachment) => void;
}

const MessageRow = ({
  item,
  authUserId,
  isActive,
  onActivate,
  onToggleReaction,
  onRetry,
  onOpenAttachment,
}: MessageRowProps) => {
  const { message, startsGroup, isMine } = item;
  const name = message.sender_name || "Team member";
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
              <MessageText text={message.body} />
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

          <ReactionBar
            isMine={isMine}
            isActive={isActive}
            onReact={(key) => onToggleReaction(message.id, key)}
          />
        </div>

        {message.attachments?.length > 0 && (
          <div className="mt-1 w-full max-w-xs space-y-1">
            {message.attachments.map((attachment, index) => (
              <button
                key={index}
                type="button"
                onClick={() => onOpenAttachment(attachment)}
                aria-label={`Open ${attachment.file_name}`}
                className="flex w-full items-center gap-2.5 rounded-xl border border-border/70 bg-background/80 p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/40"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <FileText className="size-4 text-primary" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {attachment.file_name}
                  </span>
                  {attachment.file_size && (
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {attachment.file_size}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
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
          <div className="mt-1 flex flex-wrap gap-1">
            {message.reactions.map((reaction) => {
              const meta = REACTIONS.find((r) => r.key === reaction.emoji);
              const Icon = meta?.icon ?? Star;
              const mine = reaction.users
                .map(String)
                .includes(authUserId ?? "");
              return (
                <button
                  key={reaction.emoji}
                  type="button"
                  aria-pressed={mine}
                  aria-label={`${meta?.label ?? reaction.emoji}: ${reaction.count}`}
                  onClick={() => onToggleReaction(message.id, reaction.emoji)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                    mine
                      ? "border-primary/60 bg-primary/15 font-semibold text-foreground"
                      : "border-border/60 bg-muted/40 text-muted-foreground hover:bg-muted",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-3",
                      REACTION_COLORS[reaction.emoji] ?? "text-amber-500",
                    )}
                  />
                  <span className="tabular-nums">{reaction.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const ReactionBar = ({
  isMine,
  isActive,
  onReact,
}: {
  isMine: boolean;
  isActive: boolean;
  onReact: (key: string) => void;
}) => (
  <div
    className={cn(
      "absolute -top-3.5 z-10 flex items-center gap-0.5 rounded-full border border-border bg-popover p-0.5 shadow-md transition-opacity",
      isMine ? "left-2" : "right-2",
      isActive
        ? "opacity-100"
        : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100",
    )}
  >
    {REACTIONS.map((reaction) => (
      <button
        key={reaction.key}
        type="button"
        title={reaction.label}
        aria-label={`React with ${reaction.label}`}
        onClick={() => onReact(reaction.key)}
        className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <reaction.icon
          className={cn("size-3.5", REACTION_COLORS[reaction.key])}
        />
      </button>
    ))}
  </div>
);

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
