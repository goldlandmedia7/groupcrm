import type { ComponentType, ReactNode } from "react";
import {
  FolderKanban,
  Handshake,
  Hash,
  MessageSquarePlus,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Conversation } from "../types";
import { byLatestActivity, memberInitials } from "./directMessages";
import { listTime } from "./messageFormat";

export type CompanyFilter = "all" | "goldland" | "abbadi" | "casavera";

const COMPANY_FILTERS: Array<{ value: CompanyFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "goldland", label: "Goldland" },
  { value: "abbadi", label: "Abbadi" },
  { value: "casavera", label: "Casavera" },
];

interface ConversationListProps {
  conversations: Conversation[];
  selectedId: number;
  onSelect: (id: number) => void;
  titleOf: (conversation: Conversation) => string;
  search: string;
  onSearchChange: (value: string) => void;
  companyFilter: CompanyFilter;
  onCompanyFilterChange: (value: CompanyFilter) => void;
  onNewDirectMessage: () => void;
  onNewChannel: () => void;
  className?: string;
}

export const ConversationList = ({
  conversations,
  selectedId,
  onSelect,
  titleOf,
  search,
  onSearchChange,
  companyFilter,
  onCompanyFilterChange,
  onNewDirectMessage,
  onNewChannel,
  className,
}: ConversationListProps) => {
  const ofType = (type: Conversation["type"]) =>
    conversations.filter((c) => c.type === type).sort(byLatestActivity);
  const channels = ofType("channel");
  const projectRooms = ofType("project");
  const leadChats = ofType("lead");
  const directMessages = ofType("dm");
  const isSearching = search.trim().length > 0;
  const noMatches = isSearching && conversations.length === 0;

  const renderRow = (conversation: Conversation) => (
    <ConversationRow
      key={conversation.id}
      conversation={conversation}
      title={titleOf(conversation)}
      isSelected={conversation.id === selectedId}
      onSelect={onSelect}
    />
  );

  return (
    <aside
      aria-label="Chats"
      className={cn(
        "w-full md:w-72 lg:w-80 shrink-0 flex-col overflow-hidden rounded-2xl border border-border/70 bg-card/60 shadow-sm min-h-0",
        className,
      )}
    >
      <div className="space-y-2.5 border-b border-border/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-foreground">Chats</h2>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button size="sm" className="h-9 gap-1.5 md:h-8">
                  <Plus className="size-4" />
                  New
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuItem onClick={onNewDirectMessage}>
                <MessageSquarePlus />
                Message a colleague
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onNewChannel}>
                <Hash />
                New channel
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label="Search chats"
            placeholder="Search chats"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onSearchChange("");
            }}
            className="h-9 w-full rounded-xl border border-border bg-background pl-8 pr-8 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring [&::-webkit-search-cancel-button]:hidden"
          />
          {isSearching && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onSearchChange("")}
              className="absolute right-1.5 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Company"
          className="flex gap-1 overflow-x-auto no-scrollbar"
        >
          {COMPANY_FILTERS.map((option) => {
            const isActive = companyFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => onCompanyFilterChange(option.value)}
                className={cn(
                  "shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors max-md:min-h-9 max-md:px-3",
                  isActive
                    ? "border-primary/40 bg-primary/15 text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <nav
        aria-label="Conversations"
        className="flex-1 space-y-4 overflow-y-auto p-2 scrollbar-thin"
      >
        {noMatches ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            No chats match “{search.trim()}”.
          </p>
        ) : (
          <>
            <Section title="Channels" items={channels}>
              {channels.length > 0 ? (
                channels.map(renderRow)
              ) : (
                <EmptyHint>
                  {isSearching ? "No matching channels." : "No channels yet."}
                </EmptyHint>
              )}
            </Section>

            {projectRooms.length > 0 && (
              <Section title="Project rooms" items={projectRooms}>
                {projectRooms.map(renderRow)}
              </Section>
            )}

            {leadChats.length > 0 && (
              <Section title="Lead discussions" items={leadChats}>
                {leadChats.map(renderRow)}
              </Section>
            )}

            <Section title="Direct messages" items={directMessages}>
              {directMessages.map(renderRow)}
              {!isSearching && (
                <button
                  type="button"
                  onClick={onNewDirectMessage}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-border">
                    <Plus className="size-4" />
                  </span>
                  Message a colleague
                </button>
              )}
            </Section>
          </>
        )}
      </nav>
    </aside>
  );
};

const Section = ({
  title,
  items,
  children,
}: {
  title: string;
  items: Conversation[];
  children: ReactNode;
}) => {
  const unread = items.filter((c) => c.unread_count > 0).length;
  return (
    <section className="space-y-0.5">
      <h3 className="flex items-center justify-between px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span>{title}</span>
        {unread > 0 && (
          <span className="normal-case tracking-normal text-primary">
            {unread} unread
          </span>
        )}
      </h3>
      {children}
    </section>
  );
};

const EmptyHint = ({ children }: { children: ReactNode }) => (
  <p className="px-2.5 py-1.5 text-xs text-muted-foreground">{children}</p>
);

const TYPE_ICONS: Partial<
  Record<Conversation["type"], ComponentType<{ className?: string }>>
> = {
  channel: Hash,
  project: FolderKanban,
  lead: Handshake,
  issue: Users,
};

const ConversationRow = ({
  conversation,
  title,
  isSelected,
  onSelect,
}: {
  conversation: Conversation;
  title: string;
  isSelected: boolean;
  onSelect: (id: number) => void;
}) => {
  const unread = isSelected ? 0 : conversation.unread_count;
  const hasUnread = unread > 0;
  const Icon = TYPE_ICONS[conversation.type] ?? Hash;
  const time = listTime(conversation.last_message_at);

  return (
    <button
      type="button"
      onClick={() => onSelect(conversation.id)}
      aria-current={isSelected ? "true" : undefined}
      aria-label={hasUnread ? `${title}, ${unread} unread` : title}
      className={cn(
        "relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors",
        isSelected
          ? "bg-primary/12 text-foreground before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary"
          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
      )}
    >
      {conversation.type === "dm" ? (
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
        >
          {memberInitials(title)}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/70"
        >
          <Icon className="size-4" />
        </span>
      )}
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          (hasUnread || isSelected) && "font-semibold text-foreground",
        )}
      >
        {title}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        {time && (
          <span
            className={cn(
              "text-[11px] tabular-nums",
              hasUnread
                ? "font-semibold text-primary"
                : "text-muted-foreground",
            )}
          >
            {time}
          </span>
        )}
        {hasUnread && (
          <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-bold leading-5 text-primary-foreground">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </span>
    </button>
  );
};
