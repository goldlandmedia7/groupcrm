import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActiveTenant } from "@/hooks/useTenant";
import { DealStageRulesDialog } from "./DealStageRulesDialog";
import { canManageDealRules } from "./stageRulesApi";

/**
 * Opens the stage rules of the selected company. Shown only with a company
 * selected and to people who manage that company's deals.
 */
export function DealStageRulesButton() {
  const { tenant } = useActiveTenant();
  const tenantId = tenant?.tenant_id ?? null;
  const [isOpen, setIsOpen] = useState(false);
  const { data: canManage = false } = useQuery({
    queryKey: ["deal-stage-rules-can-manage", tenantId],
    queryFn: () => canManageDealRules(tenantId as number),
    enabled: tenantId != null,
    retry: false,
  });
  if (tenantId == null || !canManage) return null;

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setIsOpen(true)}>
        <ListChecks className="size-4" />
        Stage rules
      </Button>
      {isOpen && (
        <DealStageRulesDialog
          tenantId={tenantId}
          companyName={tenant?.name ?? "this company"}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
