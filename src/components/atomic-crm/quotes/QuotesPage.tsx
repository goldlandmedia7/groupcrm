import { useMemo, useState } from "react";
import {
  useCanAccess,
  useCreate,
  useDelete,
  useGetList,
  useNotify,
  useUpdate,
} from "ra-core";
import { FileText, Plus, ScrollText, Search } from "lucide-react";
import { Link } from "react-router";
import { broadcastCrmMutation, useRealtimeSync } from "@/hooks/useRealtimeSync";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Deal, Quotation } from "../types";
import { ConfirmDeleteDialog } from "../misc/ConfirmDeleteDialog";
import { CreateQuoteModal, type NewQuotation } from "./CreateQuoteModal";
import { QuoteList } from "./QuoteList";
import { QuotesSummary } from "./QuotesSummary";
import { QuoteViewModal } from "./QuoteViewModal";
import {
  QUOTE_STATUSES,
  quoteStatusLabel,
  type QuoteStatus,
} from "./quoteStatus";
import { leadNameMap, quoteSubject } from "./quoteSubject";
import { StatCardsSkeleton, TableSkeleton } from "../misc/Skeletons";

type CompanyFilter = "all" | Quotation["operating_company"];

const COMPANY_OPTIONS: ReadonlyArray<{ id: CompanyFilter; label: string }> = [
  { id: "all", label: "All companies" },
  { id: "goldland", label: "Goldland" },
  { id: "abbadi", label: "Abbadi Tech" },
  { id: "casavera", label: "Casavera" },
];

const matchesSearch = (
  quote: Quotation,
  query: string,
  leadNames: ReadonlyMap<string, string>,
) =>
  [
    quote.quote_number,
    quote.client_name,
    quote.client_company,
    quoteSubject(quote, leadNames)?.name,
  ].some((value) => value?.toLowerCase().includes(query));

const chipClass = (selected: boolean) =>
  `px-3 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
    selected
      ? "bg-primary text-primary-foreground border-primary"
      : "bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/50"
  }`;

export const QuotesPage = () => {
  const notify = useNotify();
  const [create] = useCreate();
  const [update] = useUpdate();
  const [deleteOne] = useDelete<Quotation>();
  const { canAccess: canEdit = false } = useCanAccess({
    resource: "quotations",
    action: "edit",
  });
  const { canAccess: canDelete = false } = useCanAccess({
    resource: "quotations",
    action: "delete",
  });

  const [companyFilter, setCompanyFilter] = useState<CompanyFilter>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | QuoteStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [viewingQuote, setViewingQuote] = useState<Quotation | null>(null);
  const [editingQuote, setEditingQuote] = useState<Quotation | null>(null);
  const [deletingQuote, setDeletingQuote] = useState<Quotation | null>(null);

  const {
    data: quotes = [],
    isPending,
    refetch,
  } = useGetList<Quotation>("quotations", {
    pagination: { page: 1, perPage: 100 },
    sort: { field: "created_at", order: "DESC" },
  });

  // Quotes go to leads (enquiries); archived leads are left out of the form.
  const { data: leads = [], refetch: refetchLeads } = useGetList<Deal>(
    "deals",
    {
      pagination: { page: 1, perPage: 1000 },
      sort: { field: "id", order: "DESC" },
    },
  );
  const leadNames = useMemo(() => leadNameMap(leads), [leads]);

  useRealtimeSync(() => {
    refetch();
    refetchLeads();
  });

  // Rejects on failure so the quotation form can show the reason.
  const handleCreateQuote = async (newQuoteData: NewQuotation) => {
    await create("quotations", { data: newQuoteData }, { returnPromise: true });
    notify("Quotation created", { type: "success" });
    broadcastCrmMutation("quotations");
    refetch();
  };

  // Status, issue date and company stay as they were; the server keeps the
  // number and recomputes the totals.
  const handleUpdateQuote = async (quote: Quotation, data: NewQuotation) => {
    const changes: Partial<NewQuotation> = { ...data };
    delete changes.status;
    delete changes.issue_date;
    delete changes.tenant_id;
    await update(
      "quotations",
      { id: quote.id, data: changes, previousData: quote },
      { mutationMode: "pessimistic", returnPromise: true },
    );
    notify(`${quote.quote_number} saved`, { type: "success" });
    broadcastCrmMutation("quotations");
    refetch();
  };

  const handleDeleteQuote = async (quote: Quotation) => {
    await deleteOne(
      "quotations",
      { id: quote.id, previousData: quote },
      { mutationMode: "pessimistic", returnPromise: true },
    );
    notify(`${quote.quote_number} deleted`, { type: "success" });
    broadcastCrmMutation("quotations");
    refetch();
  };

  const markRejected = async (quote: Quotation) => {
    await update(
      "quotations",
      { id: quote.id, data: { status: "rejected" }, previousData: quote },
      { mutationMode: "pessimistic", returnPromise: true },
    );
    notify(`${quote.quote_number} marked as rejected`, { type: "success" });
    broadcastCrmMutation("quotations");
    refetch();
  };

  const startEdit = canEdit
    ? (quote: Quotation) => {
        setViewingQuote(null);
        setEditingQuote(quote);
      }
    : undefined;
  const startDelete = canDelete
    ? (quote: Quotation) => {
        setViewingQuote(null);
        setDeletingQuote(quote);
      }
    : undefined;

  const handleStatusChange = async (quote: Quotation, status: QuoteStatus) => {
    try {
      await update(
        "quotations",
        { id: quote.id, data: { status }, previousData: quote },
        { returnPromise: true },
      );
      notify(`${quote.quote_number} marked as ${quoteStatusLabel(status)}`, {
        type: "success",
      });
      broadcastCrmMutation("quotations");
      refetch();
      setViewingQuote((current) =>
        current?.id === quote.id ? { ...current, status } : current,
      );
    } catch {
      notify("Could not change the status. Please try again.", {
        type: "error",
      });
    }
  };

  const companyQuotes =
    companyFilter === "all"
      ? quotes
      : quotes.filter((q) => q.operating_company === companyFilter);
  const query = searchQuery.trim().toLowerCase();
  const visibleQuotes = companyQuotes.filter(
    (q) =>
      (statusFilter === "all" || q.status === statusFilter) &&
      (!query || matchesSearch(q, query, leadNames)),
  );
  const companiesInList = new Set(quotes.map((q) => q.operating_company));
  const isFiltered = statusFilter !== "all" || query !== "";

  const clearFilters = () => {
    setStatusFilter("all");
    setSearchQuery("");
  };

  return (
    <div className="w-full space-y-5 pb-16">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">
            Quotations
          </h1>
          <p className="text-sm text-muted-foreground">
            Quotes sent to enquiries. A lead becomes a project once the advance
            is paid.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto">
            <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search quotations"
              placeholder="Search number, client or enquiry"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full sm:w-64 min-[1600px]:focus:w-80 ui-search-expand rounded-md border border-input bg-background ps-8 pe-3 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
          <select
            aria-label="Company"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value as CompanyFilter)}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {COMPANY_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 text-xs"
            nativeButton={false}
            render={<Link to="/quotes/terms" />}
          >
            <ScrollText className="h-3.5 w-3.5" />
            General terms
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5 text-xs"
            onClick={() => setIsCreateModalOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            New quotation
          </Button>
        </div>
      </div>

      {isPending ? (
        <StatCardsSkeleton />
      ) : (
        <QuotesSummary quotes={companyQuotes} />
      )}

      <div
        role="group"
        aria-label="Filter by status"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        <button
          type="button"
          aria-pressed={statusFilter === "all"}
          onClick={() => setStatusFilter("all")}
          className={chipClass(statusFilter === "all")}
        >
          All <span className="opacity-75">({companyQuotes.length})</span>
        </button>
        {QUOTE_STATUSES.map((status) => (
          <button
            key={status.id}
            type="button"
            aria-pressed={statusFilter === status.id}
            onClick={() =>
              setStatusFilter(statusFilter === status.id ? "all" : status.id)
            }
            className={chipClass(statusFilter === status.id)}
          >
            {status.label}{" "}
            <span className="opacity-75">
              ({companyQuotes.filter((q) => q.status === status.id).length})
            </span>
          </button>
        ))}
      </div>

      {isPending ? (
        <TableSkeleton label="Loading quotations" columns={6} />
      ) : visibleQuotes.length === 0 ? (
        <Card className="space-y-3 p-12 text-center">
          <FileText className="mx-auto h-10 w-10 text-muted-foreground opacity-50" />
          {isFiltered ? (
            <>
              <h3 className="text-base font-semibold">
                No quotations match these filters
              </h3>
              <div>
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              </div>
            </>
          ) : (
            <>
              <div>
                <h3 className="text-base font-semibold">No quotations yet</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Create a quotation for an enquiry and send it to the client.
                </p>
              </div>
              <div>
                <Button
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setIsCreateModalOpen(true)}
                >
                  <Plus className="h-4 w-4" />
                  New quotation
                </Button>
              </div>
            </>
          )}
        </Card>
      ) : (
        <div className="ui-handoff">
          <QuoteList
            quotes={visibleQuotes}
            leadNames={leadNames}
            showCompany={companyFilter === "all" && companiesInList.size > 1}
            onOpen={setViewingQuote}
            onStatusChange={handleStatusChange}
            onEdit={startEdit}
            onDelete={startDelete}
          />
        </div>
      )}

      <CreateQuoteModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        leads={leads}
        onSave={handleCreateQuote}
      />

      {editingQuote && (
        <CreateQuoteModal
          key={editingQuote.id}
          isOpen
          quote={editingQuote}
          onClose={() => setEditingQuote(null)}
          leads={leads}
          onSave={(data) => handleUpdateQuote(editingQuote, data)}
        />
      )}

      {deletingQuote && (
        <ConfirmDeleteDialog
          id="quote-delete"
          title="Delete quotation?"
          description={
            <p>
              <span className="font-semibold">
                {deletingQuote.quote_number}
              </span>{" "}
              for {deletingQuote.client_name} will be deleted for everyone. This
              cannot be undone. The change is kept in the audit log.
            </p>
          }
          deleteLabel="Hold to delete quotation"
          keepLabel="Keep quotation"
          onDelete={() => handleDeleteQuote(deletingQuote)}
          onClose={() => setDeletingQuote(null)}
          fallback={{
            label: "Mark as rejected",
            appliesTo: (message) => message.includes("approved quotation"),
            hint: "Marking it rejected keeps the record and shows the client did not go ahead.",
            run: () => markRejected(deletingQuote),
          }}
        />
      )}

      <QuoteViewModal
        quote={viewingQuote}
        isOpen={viewingQuote !== null}
        onClose={() => setViewingQuote(null)}
        onStatusChange={handleStatusChange}
        leadNames={leadNames}
        onEdit={startEdit}
        onDelete={startDelete}
      />
    </div>
  );
};
