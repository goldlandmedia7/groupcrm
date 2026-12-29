import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { MessageReaction } from "../types";
import { WORK_KEY } from "../work/useWorkData";
import { listPeopleNames } from "../work/workApi";
import { personName } from "../work/workTypes";
import { REACTIONS, reactionMeta } from "./reactionTypes";

interface MessageReactionsProps {
  reactions: MessageReaction[];
  authUserId?: string;
  onReact: (key: string) => void;
}

/** The count of each reaction; tap one to add or remove your own. */
export const MessageReactions = ({
  reactions,
  authUserId,
  onReact,
}: MessageReactionsProps) => (
  <div className="mt-1 flex flex-wrap items-center gap-1">
    {reactions.map((reaction) => {
      const { label, icon: Icon, color } = reactionMeta(reaction.emoji);
      const mine = reaction.users.map(String).includes(authUserId ?? "");
      return (
        <button
          key={reaction.emoji}
          type="button"
          aria-pressed={mine}
          aria-label={`${label}: ${reaction.count}`}
          onClick={() => onReact(reaction.emoji)}
          className={cn(
            "inline-flex min-h-9 touch-manipulation items-center gap-1 rounded-full border px-3 text-xs transition-colors md:min-h-0 md:px-2 md:py-0.5 md:text-[11px]",
            mine
              ? "border-primary/60 bg-primary/15 font-semibold text-foreground"
              : "border-border/60 bg-muted/40 text-muted-foreground hover:bg-muted",
          )}
        >
          <Icon className={cn("size-3.5 md:size-3", color)} />
          <span className="tabular-nums">{reaction.count}</span>
        </button>
      );
    })}
    <Popover>
      <PopoverTrigger className="min-h-9 touch-manipulation rounded-full px-2 text-xs text-muted-foreground hover:text-foreground hover:underline md:min-h-0 md:text-[11px]">
        See who
      </PopoverTrigger>
      <PopoverContent className="max-h-64 w-60 gap-3 overflow-y-auto p-3">
        <ReactionPeople reactions={reactions} authUserId={authUserId} />
      </PopoverContent>
    </Popover>
  </div>
);

/** Mounted only while the list is open, so names load on demand. */
const ReactionPeople = ({
  reactions,
  authUserId,
}: Pick<MessageReactionsProps, "reactions" | "authUserId">) => {
  const { data: people = [], isPending } = useQuery({
    queryKey: [...WORK_KEY, "names"],
    queryFn: listPeopleNames,
    staleTime: 5 * 60_000,
    meta: { persist: false },
  });
  if (isPending) {
    return <p className="text-xs text-muted-foreground">Loading names…</p>;
  }
  const nameOf = (id: string) => {
    if (id === authUserId) return "You";
    const person = people.find((item) => item.user_id === id);
    return person ? personName(person) : "Team member";
  };
  return reactions.map((reaction) => {
    const { label, icon: Icon, color } = reactionMeta(reaction.emoji);
    return (
      <div key={reaction.emoji}>
        <p className="flex items-center gap-1.5 text-xs font-semibold">
          <Icon className={cn("size-3.5", color)} />
          {label} · {reaction.count}
        </p>
        <ul className="mt-1 space-y-0.5 text-sm">
          {reaction.users.map((id) => (
            <li key={String(id)}>{nameOf(String(id))}</li>
          ))}
        </ul>
      </div>
    );
  });
};

/** Picks a reaction: on hover with a mouse, after a tap on touch screens. */
export const ReactionBar = ({
  isMine,
  isActive,
  onReact,
  children,
}: {
  isMine: boolean;
  isActive: boolean;
  onReact: (key: string) => void;
  /** More actions, after the reactions. */
  children?: ReactNode;
}) => (
  <div
    className={cn(
      "absolute bottom-full z-10 flex items-center gap-0.5 rounded-full border border-border bg-popover p-0.5 shadow-md transition-opacity md:-top-3.5 md:bottom-auto",
      isMine
        ? "right-0 md:left-2 md:right-auto"
        : "left-0 md:left-auto md:right-2",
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
        className="inline-flex size-11 touch-manipulation items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:size-7"
      >
        <reaction.icon className={cn("size-5 md:size-3.5", reaction.color)} />
      </button>
    ))}
    {children}
  </div>
);
