import type { KeyboardEvent } from "react";
import { Link } from "react-router";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Quotation } from "../types";
import { formatAED } from "../documents/printing";
import { QuoteActionsMenu } from "./QuoteActionsMenu";
import { QuoteStatusBadge } from "./QuoteStatusBadge";
import {
  companyShortName,
  isQuoteExpired,
  type QuoteStatus,
} from "./quoteStatus";
import { quoteSubject } from "./quoteSubject";

interface QuoteListProps {
  quotes: Quotation[];
  leadNames: ReadonlyMap<string, string>;
  showCompany: boolean;
  onOpen: (quote: Quotation) => void;
  onStatusChange: (quote: Quotation, status: QuoteStatus) => void;
  onEdit?: (quote: Quotation) => void;
  onDelete?: (quote: Quotation) => void;
}

const formatAmount = (value: number) =>
  new Intl.NumberFormat("en-AE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0);

const formatDate = (iso: string) =>
  iso
    ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";

const openOnKey = (open: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    open();
  }
};

const Subject = ({
  quote,
  leadNames,
}: {
  quote: Quotation;
  leadNames: ReadonlyMap<string, string>;
}) => {
  const subject = quoteSubject(quote, leadNames);
  if (!subject) return <span className="text-muted-foreground">—</span>;
  return subject.to ? (
    <Link
      to={subject.to}
      onClick={(event) => event.stopPropagation()}
      className="hover:text-primary hover:underline"
    >
      {subject.name}
    </Link>
  ) : (
    <span>{subject.name}</span>
  );
};

const ValidUntil = ({ quote }: { quote: Quotation }) => (
  <span className="whitespace-nowrap">
    {formatDate(quote.valid_until)}
    {isQuoteExpired(quote) && (
      <span className="ms-1.5 text-[11px] font-medium text-destructive">
        Expired
      </span>
    )}
  </span>
);

const clientOrganisation = (quote: Quotation) =>
  quote.client_company && quote.client_company !== quote.client_name
    ? quote.client_company
    : null;

/** Quotations as a table on wide screens and as cards on phones. */
export const QuoteList = ({
  quotes,
  leadNames,
  showCompany,
  onOpen,
  onStatusChange,
  onEdit,
  onDelete,
}: QuoteListProps) => (
  <>
    <div className="hidden overflow-hidden rounded-lg border border-border bg-card md:block">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-40">Quotation</TableHead>
            <TableHead>Client</TableHead>
            <TableHead>Enquiry</TableHead>
            <TableHead className="w-28">Issued</TableHead>
            <TableHead className="w-36">Valid until</TableHead>
            <TableHead className="w-28">Status</TableHead>
            <TableHead className="w-32 text-right">Total (AED)</TableHead>
            <TableHead className="w-10">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {quotes.map((quote) => (
            <TableRow
              key={quote.id}
              tabIndex={0}
              onClick={() => onOpen(quote)}
              onKeyDown={openOnKey(() => onOpen(quote))}
              className="cursor-pointer focus-visible:bg-muted/50 focus-visible:outline-none"
            >
              <TableCell>
                <span className="font-medium tabular-nums">
                  {quote.quote_number}
                </span>
                {showCompany && (
                  <span className="block text-xs text-muted-foreground">
                    {companyShortName(quote.operating_company)}
                  </span>
                )}
              </TableCell>
              <TableCell className="max-w-56">
                <span className="block truncate font-medium">
                  {quote.client_name}
                </span>
                {clientOrganisation(quote) && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {clientOrganisation(quote)}
                  </span>
                )}
              </TableCell>
              <TableCell className="max-w-56 truncate">
                <Subject quote={quote} leadNames={leadNames} />
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {formatDate(quote.issue_date)}
              </TableCell>
              <TableCell className="text-muted-foreground">
                <ValidUntil quote={quote} />
              </TableCell>
              <TableCell>
                <QuoteStatusBadge status={quote.status} />
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {formatAmount(quote.total_amount)}
              </TableCell>
              <TableCell className="text-right">
                <QuoteActionsMenu
                  quote={quote}
                  leadNames={leadNames}
                  onView={onOpen}
                  onStatusChange={onStatusChange}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>

    <ul className="space-y-2 md:hidden">
      {quotes.map((quote) => (
        <li
          key={quote.id}
          tabIndex={0}
          onClick={() => onOpen(quote)}
          onKeyDown={openOnKey(() => onOpen(quote))}
          className="cursor-pointer rounded-lg border border-border bg-card p-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {quote.client_name}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {quote.quote_number}
                {showCompany &&
                  ` · ${companyShortName(quote.operating_company)}`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <QuoteStatusBadge status={quote.status} />
              <QuoteActionsMenu
                quote={quote}
                leadNames={leadNames}
                onView={onOpen}
                onStatusChange={onStatusChange}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            </div>
          </div>
          <p className="mt-1.5 truncate text-xs">
            <Subject quote={quote} leadNames={leadNames} />
          </p>
          <div className="mt-2 flex items-end justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Valid until <ValidUntil quote={quote} />
            </span>
            <span className="text-sm font-semibold text-foreground tabular-nums">
              {formatAED(quote.total_amount)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  </>
);
