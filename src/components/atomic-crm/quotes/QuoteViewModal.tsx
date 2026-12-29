import { MessageCircle, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import type { Quotation } from "../types";
import { PrintableDocument } from "../documents/PrintableDocument";
import { RecordHistoryToggle } from "../history/RecordHistory";
import { formatAED, printDocument } from "../documents/printing";
import { letterheadFor } from "../documents/letterheads";
import { QuoteActionsMenu } from "./QuoteActionsMenu";
import { QuoteDocument } from "./QuoteDocument";
import { QuoteStatusBadge } from "./QuoteStatusBadge";
import { useGeneralTerms } from "./terms/useGeneralTerms";
import {
  STATUS_ACTION,
  quoteWhatsAppUrl,
  type QuoteStatus,
} from "./quoteStatus";

interface QuoteViewModalProps {
  quote: Quotation | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusChange?: (quote: Quotation, newStatus: QuoteStatus) => void;
  /** Lead id -> name, to show which enquiry the quote is for. */
  leadNames?: ReadonlyMap<string, string>;
  onEdit?: (quote: Quotation) => void;
  onDelete?: (quote: Quotation) => void;
}

/** The usual next step for a quotation, offered as the main button. */
const NEXT_STATUS: Partial<Record<QuoteStatus, QuoteStatus>> = {
  draft: "sent",
  sent: "approved",
};

const TITLE_ID = "quote-view-title";

export const QuoteViewModal = ({
  quote,
  isOpen,
  onClose,
  onStatusChange,
  leadNames = new Map(),
  onEdit,
  onDelete,
}: QuoteViewModalProps) => {
  const { handleBackdropClick } = useModalShortcuts({ isOpen, onClose });
  const { generalTerms, isLoading: termsLoading } = useGeneralTerms(
    isOpen ? quote?.tenant_id : undefined,
    quote?.terms_snapshot,
  );

  if (!isOpen || !quote) return null;

  const letterhead = letterheadFor(quote.operating_company);
  const nextStatus = NEXT_STATUS[quote.status];

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center overflow-y-auto bg-background/80 p-2 pad-safe backdrop-blur-sm animate-in fade-in duration-150 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        className="my-2 w-full max-w-4xl space-y-4 rounded-xl border border-border bg-card p-4 shadow-xl animate-in zoom-in-95 duration-150 sm:my-6 sm:p-5"
      >
        <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={TITLE_ID}
                className="text-base font-semibold tracking-tight tabular-nums"
              >
                Quotation {quote.quote_number}
              </h2>
              <QuoteStatusBadge status={quote.status} />
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {quote.client_name} · {formatAED(quote.total_amount)} · valid
              until {quote.valid_until}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              nativeButton={false}
              render={
                <a
                  href={quoteWhatsAppUrl(quote, leadNames)}
                  target="_blank"
                  rel="noreferrer"
                />
              }
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => printDocument(quote.quote_number)}
              // Wait for the general terms, so the PDF never goes out without them.
              disabled={termsLoading}
              className="h-8 gap-1.5 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              {termsLoading ? "Preparing PDF…" : "Print / Save PDF"}
            </Button>
            {onStatusChange && nextStatus && (
              <Button
                size="sm"
                className="h-8 text-xs"
                onClick={() => onStatusChange(quote, nextStatus)}
              >
                {STATUS_ACTION[nextStatus]}
              </Button>
            )}
            {onStatusChange && (
              <QuoteActionsMenu
                quote={quote}
                leadNames={leadNames}
                onStatusChange={onStatusChange}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              aria-label="Close"
              title="Close (Esc)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <PrintableDocument letterhead={letterhead}>
          <QuoteDocument
            quote={quote}
            letterhead={letterhead}
            leadNames={leadNames}
            generalTerms={generalTerms}
          />
        </PrintableDocument>
        <RecordHistoryToggle
          kind="quotation"
          recordId={Number(quote.id)}
          className="border-t pt-4 print:hidden"
        />
      </div>
    </div>
  );
};
