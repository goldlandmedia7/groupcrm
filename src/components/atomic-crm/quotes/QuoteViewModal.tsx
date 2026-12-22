import { X, MessageCircle, Printer, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import type { Quotation } from "../types";
import { PrintableDocument } from "../documents/PrintableDocument";
import { printDocument } from "../documents/printing";
import { letterheadFor } from "../documents/letterheads";
import { QuoteDocument } from "./QuoteDocument";
import { quoteSubjectLine } from "./quoteSubject";

interface QuoteViewModalProps {
  quote: Quotation | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusChange?: (quote: Quotation, newStatus: Quotation["status"]) => void;
  /** Lead id -> name, to show which enquiry the quote is for. */
  leadNames?: ReadonlyMap<string, string>;
}

export const QuoteViewModal = ({
  quote,
  isOpen,
  onClose,
  onStatusChange,
  leadNames = new Map(),
}: QuoteViewModalProps) => {
  const { handleBackdropClick } = useModalShortcuts({ isOpen, onClose });

  if (!isOpen || !quote) return null;

  const formatAED = (value: number) => {
    return new Intl.NumberFormat("en-AE", {
      style: "currency",
      currency: "AED",
      maximumFractionDigits: 0,
    }).format(value);
  };

  const getCleanPhone = (phone?: string) => {
    if (!phone) return "";
    return phone.replace(/[^0-9]/g, "");
  };

  // Generate WhatsApp formatted text
  const cleanPhone = getCleanPhone(quote.client_phone);
  const waMilestonesText = quote.payment_milestones
    ? quote.payment_milestones
        .map(
          (m) =>
            `• ${m.percentage}%: ${formatAED(m.amount)} (${m.description})`,
        )
        .join("\n")
    : "";

  const whatsappMessage = `*QUOTATION & COMMERCIAL PROPOSAL*
*${quote.company_name}*
TRN: ${quote.trn_number}
----------------------------------------
*Quotation No:* ${quote.quote_number}
*Client:* ${quote.client_name} (${quote.client_company})
*Date:* ${quote.issue_date}
*Valid Until:* ${quote.valid_until}
${quoteSubjectLine(quote, leadNames)}----------------------------------------
*Financial Summary:*
• Subtotal: ${formatAED(quote.subtotal)}
• UAE VAT (5%): ${formatAED(quote.vat_amount)}
*Grand Total: ${formatAED(quote.total_amount)}*
----------------------------------------
*Payment Milestones:*
${waMilestonesText}
----------------------------------------
*Terms:* Official authority fees billed at actuals.
Please reply to this WhatsApp message to confirm approval or request any revisions. Thank you for your business!`;

  const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappMessage)}`;

  const handlePrint = () => printDocument(quote.quote_number);

  const letterhead = letterheadFor(quote.operating_company);

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center bg-background/80 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-150"
    >
      <div className="w-full max-w-4xl bg-card rounded-2xl border border-border shadow-2xl p-4 sm:p-6 space-y-6 my-2 sm:my-6 animate-in zoom-in-95 duration-150">
        {/* Top Action Bar (hidden when printing) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border print:hidden">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold text-primary">
              {quote.quote_number}
            </span>
            <Badge
              variant="outline"
              className={`text-[10px] capitalize font-bold ${
                quote.status === "approved"
                  ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                  : quote.status === "sent"
                    ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                    : "bg-slate-500/10 text-slate-400 border-slate-500/20"
              }`}
            >
              {quote.status}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            {/* Share via WhatsApp */}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors shadow-sm"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Share via WhatsApp
            </a>

            {/* Print / Save PDF */}
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="text-xs flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </Button>

            {onStatusChange && quote.status !== "approved" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onStatusChange(quote, "approved")}
                className="text-xs flex items-center gap-1 text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/10"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Approved
              </Button>
            )}

            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground bg-muted border border-border rounded ml-1">
              ESC
            </kbd>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <PrintableDocument letterhead={letterhead}>
          <QuoteDocument
            quote={quote}
            letterhead={letterhead}
            leadNames={leadNames}
          />
        </PrintableDocument>
      </div>
    </div>
  );
};
