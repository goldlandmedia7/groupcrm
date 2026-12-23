import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, MessageCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTenantContext } from "@/hooks/useTenant";
import { useTenantMembers } from "../misc/useTenantMembers";
import { filterMembers, memberInitials, memberName } from "./directMessages";

const COMPANIES = [
  { tenantId: 1, label: "Goldland" },
  { tenantId: 2, label: "Abbadi Tech" },
  { tenantId: 3, label: "Casavera" },
] as const;

interface NewDirectMessageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserId: string | undefined;
  /** Whether a direct message with this person already exists here. */
  hasConversationWith?: (tenantId: number, userId: string) => boolean;
  /** Rejects with a user-facing message; the dialog stays open on failure. */
  onStart: (tenantId: number, userId: string) => Promise<void>;
}

/** Opens (or reopens) a private conversation with one colleague. */
export const NewDirectMessageDialog = ({
  open,
  onOpenChange,
  currentUserId,
  hasConversationWith,
  onStart,
}: NewDirectMessageDialogProps) => {
  const { tenants, activeTenantId } = useTenantContext();
  const defaultTenantId =
    tenants.find((t) => t.id === activeTenantId)?.tenant_id ?? 1;
  const [tenantId, setTenantId] = useState<number>(defaultTenantId);
  const [query, setQuery] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Each opening starts in the company being worked in, with a clean search.
  useEffect(() => {
    if (!open) return;
    setTenantId(defaultTenantId);
    setQuery("");
    setUserId(null);
  }, [open, defaultTenantId]);

  const { members, isLoading } = useTenantMembers(tenantId, {
    enabled: open,
    excludedUserIds: currentUserId ? [currentUserId] : [],
  });
  const visible = useMemo(
    () => filterMembers(members, query),
    [members, query],
  );
  const selected = members.find((m) => m.user_id === userId);
  const selectedName = selected ? memberName(selected) : null;
  const reopens = Boolean(
    selected && hasConversationWith?.(tenantId, selected.user_id),
  );

  const start = async (id: string | null = userId) => {
    if (!id || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onStart(tenantId, id);
      onOpenChange(false);
    } catch {
      // Reported by the caller; the dialog stays open.
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New direct message</DialogTitle>
          <DialogDescription>
            A private conversation between you and one colleague. Only the two
            of you can read it.
          </DialogDescription>
        </DialogHeader>

        <label className="text-sm space-y-1 block">
          <span className="font-medium">Company</span>
          <select
            value={tenantId}
            onChange={(e) => {
              setTenantId(Number(e.target.value));
              setUserId(null);
            }}
            className="w-full px-3 py-2 rounded-md bg-background border border-border"
          >
            {COMPANIES.map((c) => (
              <option key={c.tenantId} value={c.tenantId}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && visible.length === 1) {
                e.preventDefault();
                void start(visible[0].user_id);
              }
            }}
            placeholder="Search by name or email"
            aria-label="Search colleagues"
            className="pl-9"
            autoFocus
          />
        </div>

        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2
              className="h-5 w-5 animate-spin text-muted-foreground"
              aria-label="Loading colleagues"
            />
          </div>
        ) : visible.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {members.length === 0
              ? "No other active members in this company."
              : "Nobody matches your search."}
          </p>
        ) : (
          <ul
            className="max-h-72 space-y-1 overflow-y-auto"
            aria-label="Colleagues"
          >
            {visible.map((sale) => {
              const name = memberName(sale);
              const isSelected = sale.user_id === userId;
              const existing = hasConversationWith?.(tenantId, sale.user_id);
              return (
                <li key={sale.user_id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setUserId(isSelected ? null : sale.user_id)}
                    onDoubleClick={() => void start(sale.user_id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors ${
                      isSelected
                        ? "bg-primary/10 ring-1 ring-primary/40"
                        : "hover:bg-muted"
                    }`}
                  >
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
                      aria-hidden="true"
                    >
                      {memberInitials(name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {sale.email}
                      </span>
                    </span>
                    {existing && !isSelected && (
                      <MessageCircle
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-label="You already have a conversation"
                      />
                    )}
                    {isSelected && (
                      <Check
                        className="size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void start()}
            disabled={!userId || isSubmitting}
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {selectedName
              ? `${reopens ? "Open chat with" : "Message"} ${selectedName}`
              : "Start conversation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
