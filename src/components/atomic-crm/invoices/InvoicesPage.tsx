import { useState, useMemo } from "react";
import {
  useCanAccess,
  useCreate,
  useDelete,
  useGetList,
  useNotify,
  useUpdate,
} from "ra-core";
import { useRealtimeSync, broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import {
  Receipt,
  Plus,
  Search,
  DollarSign,
  MessageCircle,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Pencil,
  Trash2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CreateInvoiceModal, type NewInvoice } from "./CreateInvoiceModal";
import { InvoiceViewModal } from "./InvoiceViewModal";
import { RecordPaymentModal } from "./RecordPaymentModal";
import type { Invoice } from "../types";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";
import { invoiceTitle, isProforma } from "./invoiceType";
import { CardListSkeleton, StatCardsSkeleton } from "../misc/Skeletons";
import { ConfirmDeleteDialog } from "../misc/ConfirmDeleteDialog";
import {
  paymentReminderMessage,
  whatsAppPhone,
  whatsAppUrl,
} from "./invoiceWhatsApp";

type InvoiceTypeFilter = "all" | "proforma" | "tax";

const TYPE_FILTERS: ReadonlyArray<{ id: InvoiceTypeFilter; label: string }> = [
  { id: "all", label: "All types" },
  { id: "proforma", label: "Proforma" },
  { id: "tax", label: "Tax invoice" },
];

export const InvoicesPage = () => {
  const notify = useNotify();
  const [create] = useCreate();
  const [update] = useUpdate<Invoice>();
  const { canAccess: canEdit = false } = useCanAccess({
    resource: "invoices",
    action: "edit",
  });
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [deleteOne] = useDelete<Invoice>();
  const { canAccess: canDelete = false } = useCanAccess({
    resource: "invoices",
    action: "delete",
  });
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null);

  const [entityFilter, setEntityFilter] = useState<number | "all">("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<InvoiceTypeFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [createType, setCreateType] = useState<"proforma" | "tax" | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);

  const {
    data: invoices = [],
    isPending,
    refetch,
  } = useGetList<Invoice>("invoices", {
    pagination: { page: 1, perPage: 100 },
    sort: { field: "issue_date", order: "DESC" },
  });

  useRealtimeSync(() => {
    refetch();
  });

  const formatAED = (value: number) => {
    return new Intl.NumberFormat("en-AE", {
      style: "currency",
      currency: "AED",
      maximumFractionDigits: 0,
    }).format(value);
  };

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (entityFilter !== "all" && inv.tenant_id !== entityFilter)
        return false;
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (
        typeFilter !== "all" &&
        isProforma(inv) !== (typeFilter === "proforma")
      )
        return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchNum = [inv.invoice_number, inv.proforma_number].some(
          (number) => number?.toLowerCase().includes(q),
        );
        const matchClient = inv.client_name.toLowerCase().includes(q);
        const matchCompany = inv.client_company.toLowerCase().includes(q);
        const matchProj = (inv.project_name || "").toLowerCase().includes(q);
        if (!matchNum && !matchClient && !matchCompany && !matchProj)
          return false;
      }
      return true;
    });
  }, [invoices, entityFilter, statusFilter, typeFilter, searchQuery]);

  // Financial KPI Metrics
  const metrics = useMemo(() => {
    const totalBilled = invoices.reduce(
      (acc, curr) => acc + curr.net_payable,
      0,
    );
    const totalCollected = invoices.reduce(
      (acc, curr) => acc + curr.amount_paid,
      0,
    );
    const totalRetention = invoices.reduce(
      (acc, curr) => acc + curr.retention_amount,
      0,
    );
    const overdueReceivables = invoices
      .filter(
        (inv) =>
          inv.status === "overdue" ||
          (inv.balance_due > 0 && new Date(inv.due_date) < new Date()),
      )
      .reduce((acc, curr) => acc + curr.balance_due, 0);

    return { totalBilled, totalCollected, totalRetention, overdueReceivables };
  }, [invoices]);

  const handleCreateInvoice = async (data: NewInvoice) => {
    // returnPromise makes a failed save reject so the form can show it.
    await create("invoices", { data }, { returnPromise: true });
    broadcastCrmMutation("invoices");
    refetch();
  };

  // The server keeps the number and company, recomputes the totals, and
  // freezes the amounts once a payment has been received.
  // The database refuses an invoice with payments recorded; the dialog shows
  // its message.
  const handleDeleteInvoice = async (invoice: Invoice) => {
    await deleteOne(
      "invoices",
      { id: invoice.id, previousData: invoice },
      { mutationMode: "pessimistic", returnPromise: true },
    );
    notify(`${invoice.invoice_number} deleted`, { type: "success" });
    broadcastCrmMutation("invoices");
    refetch();
  };

  const handleUpdateInvoice = async (invoice: Invoice, data: NewInvoice) => {
    const changes: Partial<NewInvoice> = { ...data };
    delete changes.tenant_id;
    delete changes.balance_due;
    await update(
      "invoices",
      { id: invoice.id, data: changes, previousData: invoice },
      { mutationMode: "pessimistic", returnPromise: true },
    );
    notify(`${invoice.invoice_number} saved`, { type: "success" });
    broadcastCrmMutation("invoices");
    refetch();
  };

  // The payment is already saved by RecordPaymentModal; refresh the views.
  const handlePaymentRecorded = (updated: Invoice) => {
    broadcastCrmMutation("invoices");
    refetch();
    if (selectedInvoice && selectedInvoice.id === updated.id) {
      setSelectedInvoice(updated);
    }
  };

  const handleWhatsApp = (inv: Invoice) => {
    window.open(
      whatsAppUrl(inv.client_phone, paymentReminderMessage(inv)),
      "_blank",
    );
    notify(
      whatsAppPhone(inv.client_phone)
        ? `Opened WhatsApp payment reminder for ${inv.client_name}`
        : `No phone saved for ${inv.client_name}: choose the chat in WhatsApp`,
      { type: "info" },
    );
  };

  return (
    <div className="space-y-6 md:p-6 max-w-7xl mx-auto animate-in fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">
                Commercial Invoices & Retention
              </h2>
              <p className="text-xs text-muted-foreground">
                Send a proforma to ask for payment, or issue a tax invoice
                straight away. A paid proforma becomes the tax invoice.
              </p>
            </div>
          </div>
        </div>

        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={() => setCreateType("tax")}
            className="flex-1 text-xs font-semibold gap-1.5 sm:flex-none"
          >
            <Plus className="w-4 h-4" /> New tax invoice
          </Button>
          <Button
            type="button"
            onClick={() => setCreateType("proforma")}
            className="flex-1 bg-primary text-primary-foreground text-xs font-semibold gap-1.5 shadow-lg sm:flex-none"
          >
            <Plus className="w-4 h-4" /> New proforma invoice
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      {isPending ? (
        <StatCardsSkeleton />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 max-md:gap-2">
          <Card className="bg-card/40 border-border/80 shadow-sm">
            <CardContent className="p-5 max-md:px-3 max-md:py-0 flex-row items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Total Net Invoiced
                </p>
                <p className="text-base md:text-2xl font-bold tracking-tight tabular-nums text-foreground mt-1">
                  {formatAED(metrics.totalBilled)}
                </p>
                <span className="text-[10px] text-muted-foreground">
                  {invoices.length} Invoices Issued
                </span>
              </div>
              <div className="hidden md:block p-3 rounded-2xl bg-primary/10 text-primary border border-primary/20">
                <Receipt className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card/40 border-border/80 shadow-sm">
            <CardContent className="p-5 max-md:px-3 max-md:py-0 flex-row items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Collections Received
                </p>
                <p className="text-base md:text-2xl font-bold tracking-tight tabular-nums text-emerald-400 mt-1">
                  {formatAED(metrics.totalCollected)}
                </p>
                <span className="text-[10px] text-emerald-500/80">
                  {metrics.totalBilled > 0
                    ? Math.round(
                        (metrics.totalCollected / metrics.totalBilled) * 100,
                      )
                    : 0}
                  % Collection Rate
                </span>
              </div>
              <div className="hidden md:block p-3 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <DollarSign className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card/40 border-border/80 shadow-sm">
            <CardContent className="p-5 max-md:px-3 max-md:py-0 flex-row items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  UAE DLP Retention Held
                </p>
                <p className="text-base md:text-2xl font-bold tracking-tight tabular-nums text-blue-400 mt-1">
                  {formatAED(metrics.totalRetention)}
                </p>
                <span className="text-[10px] text-blue-400/80">
                  10% Standard Escrow
                </span>
              </div>
              <div className="hidden md:block p-3 rounded-2xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
                <Lock className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card/40 border-border/80 shadow-sm">
            <CardContent className="p-5 max-md:px-3 max-md:py-0 flex-row items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Pending / Overdue
                </p>
                <p className="text-base md:text-2xl font-bold tracking-tight tabular-nums text-amber-400 mt-1">
                  {formatAED(metrics.overdueReceivables)}
                </p>
                <span className="text-[10px] text-amber-400/80">
                  Requires Follow-up
                </span>
              </div>
              <div className="hidden md:block p-3 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-card/60 p-4 rounded-2xl border border-border">
        <div className="flex flex-wrap items-center gap-2">
          {/* Entity Filters */}
          <div className="flex max-w-full items-center overflow-x-auto no-scrollbar bg-muted/60 p-1 rounded-xl border border-border/60 text-xs font-medium">
            <button
              type="button"
              onClick={() => setEntityFilter("all")}
              className={`shrink-0 whitespace-nowrap px-3 py-1.5 max-md:min-h-9 rounded-lg transition-all ${
                entityFilter === "all"
                  ? "bg-background text-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All Entities
            </button>
            <button
              type="button"
              onClick={() => setEntityFilter(1)}
              className={`shrink-0 whitespace-nowrap px-3 py-1.5 max-md:min-h-9 rounded-lg transition-all ${
                entityFilter === 1
                  ? "bg-background text-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Goldland
            </button>
            <button
              type="button"
              onClick={() => setEntityFilter(2)}
              className={`shrink-0 whitespace-nowrap px-3 py-1.5 max-md:min-h-9 rounded-lg transition-all ${
                entityFilter === 2
                  ? "bg-background text-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Abbadi
            </button>
            <button
              type="button"
              onClick={() => setEntityFilter(3)}
              className={`shrink-0 whitespace-nowrap px-3 py-1.5 max-md:min-h-9 rounded-lg transition-all ${
                entityFilter === 3
                  ? "bg-background text-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Casavera
            </button>
          </div>

          {/* Proforma or tax invoice */}
          <div className="flex max-w-full items-center overflow-x-auto no-scrollbar bg-muted/60 p-1 rounded-xl border border-border/60 text-xs font-medium">
            {TYPE_FILTERS.map((type) => (
              <button
                key={type.id}
                type="button"
                aria-pressed={typeFilter === type.id}
                onClick={() => setTypeFilter(type.id)}
                className={`shrink-0 whitespace-nowrap px-2.5 py-1.5 max-md:min-h-9 rounded-lg transition-all ${
                  typeFilter === type.id
                    ? "bg-background text-foreground shadow"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {type.label}
              </button>
            ))}
          </div>

          {/* Status Filters */}
          <div className="flex max-w-full items-center overflow-x-auto no-scrollbar bg-muted/60 p-1 rounded-xl border border-border/60 text-xs font-medium">
            {["all", "pending", "partially_paid", "paid", "overdue"].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`shrink-0 whitespace-nowrap px-2.5 py-1.5 max-md:min-h-9 rounded-lg capitalize transition-all ${
                    statusFilter === st
                      ? "bg-background text-foreground shadow"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {st === "all" ? "All Status" : st.replace("_", " ")}
                </button>
              ),
            )}
          </div>
        </div>

        {/* Search Input */}
        <div className="relative md:min-w-[260px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search invoice #, client, project..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full text-xs pl-9 pr-3 py-2 bg-muted/40 border border-border rounded-xl text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      </div>

      {/* Invoice List */}
      {isPending && <CardListSkeleton label="Loading invoices" count={4} />}
      <div className={`space-y-3 ${isPending ? "" : "ui-handoff"}`}>
        {filteredInvoices.map((inv) => (
          <Card
            key={inv.id}
            className="bg-card/40 border-border/80 hover:bg-card/70 transition-all shadow-sm"
          >
            <CardContent className="p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              {/* Left Column: Number, Entity, Client, Project */}
              <div className="space-y-1.5 max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-base tracking-wide tabular-nums text-foreground">
                    {inv.invoice_number}
                  </span>
                  <Badge variant="secondary" className="text-[10px]">
                    {invoiceTitle(inv)}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={
                      inv.tenant_id === 1
                        ? "bg-amber-500/10 text-amber-400 border-amber-500/20 text-[10px]"
                        : inv.tenant_id === 2
                          ? "bg-blue-500/10 text-blue-400 border-blue-500/20 text-[10px]"
                          : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 text-[10px]"
                    }
                  >
                    {inv.company_name}
                  </Badge>
                  <InvoiceStatusBadge
                    status={inv.status}
                    className="text-[10px]"
                  />
                </div>

                <div className="text-xs text-foreground">
                  <span className="font-bold">{inv.client_name}</span> (
                  {inv.client_company})
                </div>

                <div className="text-xs text-muted-foreground flex items-center gap-3">
                  <span>
                    Project:{" "}
                    <strong className="text-foreground">
                      {inv.project_name || "Commercial Contract"}
                    </strong>
                  </span>
                  <span>•</span>
                  <span>Due: {inv.due_date}</span>
                </div>
              </div>

              {/* Right Column: Financial Figures & Actions */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 w-full lg:w-auto justify-between lg:justify-end">
                <div className="text-left sm:text-right">
                  <div className="text-xs text-muted-foreground">
                    Net Invoiced:
                  </div>
                  <div className="text-lg font-bold tracking-tight tabular-nums text-foreground">
                    {formatAED(inv.net_payable)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Bal Due:{" "}
                    <span className="font-bold text-amber-400">
                      {formatAED(inv.balance_due)}
                    </span>
                    {inv.retention_amount > 0 && (
                      <span className="ml-2 text-blue-400 font-medium">
                        (DLP: {formatAED(inv.retention_amount)})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {inv.balance_due > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setPaymentInvoice(inv)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1 font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Pay
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleWhatsApp(inv)}
                    className="text-xs border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedInvoice(inv)}
                    className="text-xs gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> View
                  </Button>

                  {canEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingInvoice(inv)}
                      className="text-xs gap-1"
                      aria-label={`Edit ${inv.invoice_number}`}
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </Button>
                  )}

                  {canDelete && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeletingInvoice(inv)}
                      className="size-8 text-muted-foreground hover:text-destructive"
                      aria-label={`Delete ${inv.invoice_number}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}

        {!isPending && filteredInvoices.length === 0 && (
          <div className="text-center py-12 text-muted-foreground border border-dashed rounded-2xl">
            <Receipt className="w-10 h-10 mx-auto opacity-30 mb-2" />
            <p className="text-sm font-semibold">No invoices found.</p>
            <p className="text-xs">
              Adjust your search, or create a proforma or tax invoice.
            </p>
          </div>
        )}
      </div>

      {/* Modals */}
      <CreateInvoiceModal
        isOpen={createType !== null}
        onClose={() => setCreateType(null)}
        documentType={createType ?? "proforma"}
        onSave={handleCreateInvoice}
      />

      {editingInvoice && (
        <CreateInvoiceModal
          key={editingInvoice.id}
          isOpen
          invoice={editingInvoice}
          onClose={() => setEditingInvoice(null)}
          onSave={(data) => handleUpdateInvoice(editingInvoice, data)}
        />
      )}

      {deletingInvoice && (
        <ConfirmDeleteDialog
          id="invoice-delete"
          title={`Delete ${invoiceTitle(deletingInvoice).toLowerCase()}?`}
          description={
            <p>
              <span className="font-semibold">
                {deletingInvoice.invoice_number}
              </span>{" "}
              for {deletingInvoice.client_name} will be deleted for everyone. An
              invoice with payments recorded cannot be deleted. This cannot be
              undone. The change is kept in the audit log.
            </p>
          }
          deleteLabel="Hold to delete invoice"
          keepLabel="Keep invoice"
          onDelete={() => handleDeleteInvoice(deletingInvoice)}
          onClose={() => setDeletingInvoice(null)}
        />
      )}

      <InvoiceViewModal
        invoice={selectedInvoice}
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        onRecordPayment={(inv) => {
          setSelectedInvoice(null);
          setPaymentInvoice(inv);
        }}
      />

      <RecordPaymentModal
        invoice={paymentInvoice}
        isOpen={Boolean(paymentInvoice)}
        onClose={() => setPaymentInvoice(null)}
        onPaymentRecorded={handlePaymentRecorded}
      />
    </div>
  );
};
