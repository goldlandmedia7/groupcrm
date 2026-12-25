import { Droppable } from "@hello-pangea/dnd";
import { cn } from "@/lib/utils";

import { useConfigurationContext } from "../root/ConfigurationContext";
import type { Deal } from "../types";
import { findDealLabel } from "./dealUtils";
import { DealCard } from "./DealCard";

export const DealColumn = ({
  stage,
  deals,
}: {
  stage: string;
  deals: Deal[];
}) => {
  const totalAmount = deals.reduce((sum, deal) => sum + deal.amount, 0);
  const { dealStages, currency } = useConfigurationContext();
  return (
    <div className="flex min-w-[min(80vw,17rem)] flex-1 snap-start flex-col rounded-2xl bg-muted/40 p-2 pb-4 ring-1 ring-border/60">
      <div className="flex items-center gap-2 px-1.5 pt-1">
        <h3 className="min-w-0 truncate text-sm font-semibold">
          {findDealLabel(dealStages, stage)}
        </h3>
        <span className="rounded-full bg-background px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground ring-1 ring-border">
          {deals.length}
        </span>
        <span className="ml-auto text-xs font-medium tabular-nums text-muted-foreground">
          {totalAmount.toLocaleString("en-US", {
            notation: "compact",
            style: "currency",
            currency,
            currencyDisplay: "narrowSymbol",
            maximumSignificantDigits: 3,
          })}
        </span>
      </div>
      <Droppable droppableId={stage}>
        {(droppableProvided, snapshot) => (
          <div
            ref={droppableProvided.innerRef}
            {...droppableProvided.droppableProps}
            className={cn(
              "mt-2 flex min-h-24 flex-1 flex-col gap-2 rounded-xl transition-colors",
              snapshot.isDraggingOver && "bg-primary/5 ring-1 ring-primary/30",
            )}
          >
            {deals.map((deal, index) => (
              <DealCard key={deal.id} deal={deal} index={index} />
            ))}
            {deals.length === 0 && !snapshot.isDraggingOver && (
              <p className="flex h-24 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                No leads
              </p>
            )}
            {droppableProvided.placeholder}
          </div>
        )}
      </Droppable>
    </div>
  );
};
