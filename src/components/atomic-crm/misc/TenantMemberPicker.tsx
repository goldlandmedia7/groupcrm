import { Loader2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useTenantMembers } from "./useTenantMembers";

interface TenantMemberPickerProps {
  tenantId: number | undefined;
  enabled: boolean;
  excludedUserIds?: string[];
  selected: string[];
  onToggle: (userId: string) => void;
  emptyMessage: string;
  /** Prefix for checkbox ids, unique per page. */
  idPrefix: string;
}

export const TenantMemberPicker = ({
  tenantId,
  enabled,
  excludedUserIds,
  selected,
  onToggle,
  emptyMessage,
  idPrefix,
}: TenantMemberPickerProps) => {
  const { members, isLoading } = useTenantMembers(tenantId, {
    enabled,
    excludedUserIds,
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-6">
        <Loader2
          className="h-5 w-5 animate-spin text-muted-foreground"
          aria-label="Loading members"
        />
      </div>
    );
  }

  if (members.length === 0) {
    return (
      <p className="text-xs text-muted-foreground text-center py-6">
        {emptyMessage}
      </p>
    );
  }

  return (
    <div className="max-h-72 overflow-y-auto space-y-1" role="list">
      {members.map((sale) => {
        const inputId = `${idPrefix}-${sale.user_id}`;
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
              onCheckedChange={() => onToggle(sale.user_id)}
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
      })}
    </div>
  );
};
