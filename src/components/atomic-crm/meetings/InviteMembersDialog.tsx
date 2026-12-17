import { useState } from "react";
import { useGetList, useNotify } from "ra-core";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Meeting, Sale } from "../types";
import { inviteMeetingMembers } from "./livekitService";

interface TenantMembershipRow {
  id: number;
  user_id: string;
  status: string;
}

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

  const { data: memberships = [], isPending: isMembershipsPending } =
    useGetList<TenantMembershipRow>(
      "tenant_memberships",
      {
        filter: { tenant_id: meeting.tenant_id, status: "active" },
        pagination: { page: 1, perPage: 500 },
      },
      { enabled: open, meta: { persist: false } },
    );

  const excluded = new Set(excludedUserIds);
  const candidateIds = [
    ...new Set(memberships.map((m) => m.user_id).filter(Boolean)),
  ].filter((id) => !excluded.has(id));

  const { data: profiles = [], isPending: isProfilesPending } =
    useGetList<Sale>(
      "sales",
      {
        filter: { "user_id@in": `(${candidateIds.join(",")})` },
        pagination: { page: 1, perPage: candidateIds.length || 1 },
        sort: { field: "first_name", order: "ASC" },
      },
      { enabled: open && candidateIds.length > 0, meta: { persist: false } },
    );
  const candidates = profiles.filter((sale) => !sale.disabled);
  const isLoading =
    isMembershipsPending || (candidateIds.length > 0 && isProfilesPending);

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

        <div className="max-h-72 overflow-y-auto space-y-1" role="list">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : candidates.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-6">
              Everyone in this company has already been invited.
            </p>
          ) : (
            candidates.map((sale) => {
              const inputId = `invite-${sale.user_id}`;
              return (
                <label
                  key={sale.user_id}
                  htmlFor={inputId}
                  role="listitem"
                  className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted cursor-pointer text-sm"
                >
                  <Checkbox
                    id={inputId}
                    checked={selected.includes(sale.user_id)}
                    onCheckedChange={() => toggle(sale.user_id)}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">
                      {sale.first_name} {sale.last_name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {sale.email}
                    </span>
                  </span>
                </label>
              );
            })
          )}
        </div>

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
