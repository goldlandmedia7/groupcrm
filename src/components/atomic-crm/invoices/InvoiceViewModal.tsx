import { X, MessageCircle, Printer, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useModalShortcuts } from "@/hooks/useModalShortcuts";
import type { Invoice } from "../types";
import { PrintableDocument } from "../documents/PrintableDocument";
import { RecordHistoryToggle } from "../history/RecordHistory";
import { printDocument } from "../documents/printing";
import { letterheadFor } from "../documents/letterheads";
import { InvoiceDocument } from "./InvoiceDocument";
import { invoiceNotificationMessage, whatsAppUrl } from "./invoiceWhatsApp";

interface InvoiceViewModalProps {
  invoice: Invoice | null;
  isOpen: boolean;
  onClose: () => void;
  onRecordPayment?: (invoice: Invoice) => void;
}

export const InvoiceViewModal = ({
  invoice,
  isOpen,
  onClose,
  onRecordPayment,
}: InvoiceViewModalProps) => {
  const { handleBackdropClick } = useModalShortcuts({ isOpen, onClose });

  if (!isOpen || !invoice) return null;

  const handlePrint = () => printDocument(invoice.invoice_number);
  const letterhead = letterheadFor(invoice.operating_company);

  const handleWhatsApp = () => {
    window.open(
      whatsAppUrl(invoice.client_phone, invoiceNotificationMessage(invoice)),
      "_blank",
    );
  };

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center-safe justify-center p-2 sm:p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl bg-card text-card-foreground border border-border rounded-2xl shadow-2xl overflow-hidden my-2 sm:my-8 animate-in zoom-in-95 duration-150">
        {/* Top Control Bar (Hidden during print) */}
        <div className="flex items-center justify-between p-4 border-b border-border/80 bg-muted/40 print:hidden">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase">
              Commercial Tax Invoice
            </span>
            <Badge
              variant="outline"
              className={
                invoice.status === "paid"
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : invoice.status === "partially_paid"
                    ? "bg-blue-500/10 text-blue-400 border-blue-500/30"
                    : invoice.status === "overdue"
                      ? "bg-red-500/10 text-red-400 border-red-500/30"
                      : "bg-amber-500/10 text-amber-400 border-amber-500/30"
              }
            >
              {invoice.status.toUpperCase()}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            {invoice.balance_due > 0 && onRecordPayment && (
              <Button
                type="button"
                size="sm"
                onClick={() => onRecordPayment(invoice)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1 font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Record Payment
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleWhatsApp}
              className="text-xs border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 gap-1"
            >
              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Reminder
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="text-xs gap-1"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </Button>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground bg-muted border border-border rounded ml-1">
              ESC
            </kbd>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted ml-1 transition-colors"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-3 sm:p-6">
          <PrintableDocument letterhead={letterhead}>
            <InvoiceDocument invoice={invoice} letterhead={letterhead} />
          </PrintableDocument>
          <RecordHistoryToggle
            kind="invoice"
            recordId={Number(invoice.id)}
            className="mt-4 border-t pt-4 print:hidden"
          />
        </div>
      </div>
    </div>
  );
};
