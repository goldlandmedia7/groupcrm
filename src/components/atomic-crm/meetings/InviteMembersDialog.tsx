import { useState } from "react";
import { useNotify } from "ra-core";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Meeting } from "../types";
import { TenantMemberPicker } from "../misc/TenantMemberPicker";
import { inviteMeetingMembers } from "./livekitService";

interface InviteMembersDialogProps {
  meeting: Meeting;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Users already invited (or the host): not offered again. */
  excludedUserIds: string[];
  onInvited: () => void;
}

/**
 * Lists the active members of the MEETING's company. The server re-checks
 * every invitee (active, in-date membership of that tenant) regardless.
 */
export const InviteMembersDialog = ({
  meeting,
  open,
  onOpenChange,
  excludedUserIds,
  onInvited,
}: InviteMembersDialogProps) => {
  const notify = useNotify();
  const [selected, setSelected] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toggle = (userId: string) =>
    setSelected((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );

  const handleOpenChange = (next: boolean) => {
    if (!next) setSelected([]);
    onOpenChange(next);
  };

  const handleInvite = async () => {
    if (selected.length === 0) return;
    setIsSubmitting(true);
    try {
      const result = await inviteMeetingMembers(meeting.id, selected);
      const skipped = result.not_eligible.length;
      notify(
        `${result.invited.length} invited` +
          (result.already_invited.length
            ? `, ${result.already_invited.length} already invited`
            : "") +
          (skipped ? `, ${skipped} not eligible for this company` : ""),
        { type: skipped ? "warning" : "success" },
      );
      onInvited();
      handleOpenChange(false);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not send invitations",
        {
          type: "error",
        },
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite team members</DialogTitle>
          <DialogDescription>
            Invitees ask to join from the meeting page and you admit them from
            the waiting room.
          </DialogDescription>
        </DialogHeader>

        <TenantMemberPicker
          tenantId={meeting.tenant_id}
          enabled={open}
          excludedUserIds={excludedUserIds}
          selected={selected}
          onToggle={toggle}
          emptyMessage="Everyone in this company has already been invited."
          idPrefix="invite"
        />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void handleInvite()}
            disabled={selected.length === 0 || isSubmitting}
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Invite {selected.length > 0 ? `(${selected.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
