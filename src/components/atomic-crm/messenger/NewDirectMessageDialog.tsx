import { useState } from "react";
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
import { TenantMemberPicker } from "../misc/TenantMemberPicker";

const COMPANIES = [
  { tenantId: 1, label: "Goldland" },
  { tenantId: 2, label: "Abbadi Tech" },
  { tenantId: 3, label: "Casavera" },
] as const;

interface NewDirectMessageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserId: string | undefined;
  /** Rejects with a user-facing message; the dialog stays open on failure. */
  onStart: (tenantId: number, userId: string) => Promise<void>;
}

/** Opens (or reuses) a private conversation with one colleague. */
export const NewDirectMessageDialog = ({
  open,
  onOpenChange,
  currentUserId,
  onStart,
}: NewDirectMessageDialogProps) => {
  const [tenantId, setTenantId] = useState<number>(1);
  const [userId, setUserId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleStart = async () => {
    if (!userId) return;
    setIsSubmitting(true);
    try {
      await onStart(tenantId, userId);
      setUserId(null);
      onOpenChange(false);
    } catch {
      // Reported by the caller.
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
            A private conversation between you and one colleague.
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

        <TenantMemberPicker
          tenantId={tenantId}
          enabled={open}
          excludedUserIds={currentUserId ? [currentUserId] : []}
          selected={userId ? [userId] : []}
          onToggle={(id) =>
            setUserId((current) => (current === id ? null : id))
          }
          emptyMessage="No other active members in this company."
          idPrefix="dm-member"
        />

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
            onClick={() => void handleStart()}
            disabled={!userId || isSubmitting}
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Start conversation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
