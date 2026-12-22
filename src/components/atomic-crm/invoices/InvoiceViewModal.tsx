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

  const formatAED = (value: number) => {
    return new Intl.NumberFormat("en-AE", {
      style: "currency",
      currency: "AED",
      maximumFractionDigits: 0,
    }).format(value);
  };

  const handlePrint = () => printDocument(invoice.invoice_number);
  const letterhead = letterheadFor(invoice.operating_company);

  const handleWhatsApp = () => {
    const cleanPhone = (invoice.client_phone || "+971501234567").replace(
      /[^0-9]/g,
      "",
    );
    const statusText =
      invoice.status === "paid"
        ? "[PAID IN FULL]"
        : invoice.status === "partially_paid"
          ? "[PARTIALLY PAID]"
          : "[PAYMENT DUE]";

    const message = [
      `*TAX INVOICE NOTIFICATION*`,
      `*${invoice.company_name}*`,
      `TRN: ${invoice.trn_number}`,
      `---------------------------------`,
      `Dear *${invoice.client_name}* (${invoice.client_company}),`,
      `Here is the commercial tax invoice details for *${invoice.project_name || "Commercial Project"}*:`,
      ``,
      `• *Invoice No:* ${invoice.invoice_number}`,
      `• *Status:* ${statusText}`,
      `• *Issue Date:* ${invoice.issue_date}`,
      `• *Due Date:* ${invoice.due_date}`,
      ``,
      `• *Gross Milestone:* ${formatAED(invoice.gross_amount)}`,
      `• *UAE Federal VAT (5%):* ${formatAED(invoice.vat_amount)}`,
      `• *10% Contract Retention Held:* -${formatAED(invoice.retention_amount)}`,
      `• *Net Payable:* ${formatAED(invoice.net_payable)}`,
      `• *Total Received:* ${formatAED(invoice.amount_paid)}`,
      `• *Outstanding Balance Due:* *${formatAED(invoice.balance_due)}*`,
      ``,
      `*Bank Transfer Details:*`,
      `• Bank: ${invoice.bank_name || "Emirates NBD"}`,
      `• IBAN: ${invoice.bank_iban || "AE450260001002345678001"}`,
      `---------------------------------`,
      `Please reply with payment transfer confirmation. Thank you!`,
    ].join("\n");

    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, "_blank");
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
