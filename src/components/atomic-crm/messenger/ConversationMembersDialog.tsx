import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNotify } from "ra-core";
import { Loader2, LogOut, UserMinus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Conversation } from "../types";
import { TenantMemberPicker } from "../misc/TenantMemberPicker";
import { useConfirmDialog } from "../misc/useConfirmDialog";
import {
  addConversationParticipants,
  canManageConversationMembers,
  removeConversationParticipant,
} from "./chatApi";
import { useConversationParticipants } from "./useConversationParticipants";

interface ConversationMembersDialogProps {
  conversation: Conversation;
  currentUserId: string;
  /** CRM administrator: may manage any conversation. */
  isAdministrator: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the caller left the conversation. */
  onLeft: () => void;
}

const isRecordDiscussion = (conversation: Conversation) =>
  conversation.discussion_deal_id != null ||
  conversation.discussion_project_id != null;

/**
 * Members of a conversation. Whoever the server says may manage it adds or
 * removes members; everyone can leave. The server enforces the same rules.
 */
export const ConversationMembersDialog = ({
  conversation,
  currentUserId,
  isAdministrator,
  open,
  onOpenChange,
  onLeft,
}: ConversationMembersDialogProps) => {
  const notify = useNotify();
  const [selected, setSelected] = useState<string[]>([]);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const { confirm, confirmDialog } = useConfirmDialog();

  const { participants, isPending, error, refetch } =
    useConversationParticipants([conversation.id], open);

  // The server knows every rule (record editors, conversations.manage); the
  // role check below is only a fallback while it answers or if it cannot.
  const { data: serverCanManage } = useQuery({
    queryKey: ["conversation-can-manage-members", conversation.id],
    queryFn: () => canManageConversationMembers(conversation.id),
    enabled: open,
    retry: false,
  });

  const me = participants.find((p) => p.user_id === currentUserId);
  const canManage =
    serverCanManage ??
    (isAdministrator ||
      me?.participant_role === "owner" ||
      me?.participant_role === "admin");
  const isDiscussion = isRecordDiscussion(conversation);
  const canAddMembers = canManage && conversation.type !== "dm";

  const toggle = (userId: string) =>
    setSelected((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );

  const handleAdd = async () => {
    if (selected.length === 0) return;
    setIsAdding(true);
    try {
      const added = await addConversationParticipants(
        conversation.id,
        selected,
      );
      const skipped = selected.length - added.length;
      notify(
        `${added.length} added` +
          (skipped ? `, ${skipped} already members or not eligible` : ""),
        { type: skipped ? "warning" : "success" },
      );
      setSelected([]);
      refetch();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Members could not be added",
        {
          type: "error",
        },
      );
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemove = async (userId: string) => {
    const isLeaving = userId === currentUserId;
    const person = participants.find((p) => p.user_id === userId);
    const confirmed = await confirm(
      isLeaving
        ? {
            title: "Leave this conversation?",
            body: "You will stop getting its messages. Someone in it will have to add you back if you want to return.",
            confirmLabel: "Leave conversation",
            cancelLabel: "Stay",
          }
        : {
            title: `Remove ${person?.displayName ?? "this person"}?`,
            body: isDiscussion
              ? "They will stop seeing this discussion and cannot rejoin it themselves. You can add them back later."
              : "They will stop seeing this conversation and its messages. You can add them back later.",
            confirmLabel: "Remove from conversation",
          },
    );
    if (!confirmed) return;
    setBusyUserId(userId);
    try {
      await removeConversationParticipant(conversation.id, userId);
      if (userId === currentUserId) {
        notify("You left the conversation", { type: "info" });
        onOpenChange(false);
        onLeft();
        return;
      }
      notify(`${person?.displayName ?? "Member"} removed`, { type: "info" });
      refetch();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not remove member", {
        type: "error",
      });
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Members{participants.length > 0 ? ` (${participants.length})` : ""}
          </DialogTitle>
          <DialogDescription>
            {isDiscussion
              ? "Only members can read and post here. People who can edit this record, and administrators, choose who is in the discussion."
              : "Only members can read and post in this conversation."}
          </DialogDescription>
        </DialogHeader>

        {isPending ? (
          <div className="flex justify-center py-6">
            <Loader2
              className="h-5 w-5 animate-spin text-muted-foreground"
              aria-label="Loading members"
            />
          </div>
        ) : error ? (
          <p role="alert" className="text-sm text-destructive py-4">
            Members could not be loaded.
          </p>
        ) : (
          <ul className="space-y-1 max-h-64 overflow-y-auto">
            {participants.map((p) => {
              const isMe = p.user_id === currentUserId;
              // A direct message stays between its two people.
              const canRemove =
                !isMe &&
                conversation.type !== "dm" &&
                canManage &&
                (p.participant_role !== "owner" || isAdministrator);
              return (
                <li
                  key={p.user_id}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {p.displayName}
                    {isMe ? " (you)" : ""}
                  </span>
                  {p.participant_role !== "member" && (
                    <Badge variant="secondary" className="capitalize">
                      {p.participant_role}
                    </Badge>
                  )}
                  {canRemove && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${p.displayName}`}
                      disabled={busyUserId !== null}
                      onClick={() => void handleRemove(p.user_id)}
                    >
                      {busyUserId === p.user_id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <UserMinus className="h-4 w-4" />
                      )}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {canAddMembers && !isPending && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-sm font-medium">Add members</p>
            <TenantMemberPicker
              tenantId={conversation.tenant_id}
              enabled={open}
              excludedUserIds={participants.map((p) => p.user_id)}
              selected={selected}
              onToggle={toggle}
              emptyMessage="Everyone in this company is already a member."
              idPrefix="chat-member"
            />
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {me ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleRemove(currentUserId)}
              disabled={busyUserId !== null}
            >
              <LogOut className="h-4 w-4" />
              Leave
            </Button>
          ) : (
            <span />
          )}
          {canAddMembers && (
            <Button
              type="button"
              onClick={() => void handleAdd()}
              disabled={selected.length === 0 || isAdding}
            >
              {isAdding && <Loader2 className="h-4 w-4 animate-spin" />}
              Add {selected.length > 0 ? `(${selected.length})` : ""}
            </Button>
          )}
        </DialogFooter>
        {confirmDialog}
      </DialogContent>
    </Dialog>
  );
};
