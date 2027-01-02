import {
  Eye,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Quotation } from "../types";
import {
  QUOTE_STATUSES,
  STATUS_ACTION,
  quoteWhatsAppUrl,
  type QuoteStatus,
} from "./quoteStatus";

interface QuoteActionsMenuProps {
  quote: Quotation;
  leadNames: ReadonlyMap<string, string>;
  onView?: (quote: Quotation) => void;
  onStatusChange: (quote: Quotation, status: QuoteStatus) => void;
  /** Shown only to people allowed to edit quotations. */
  onEdit?: (quote: Quotation) => void;
  /** Shown only to people allowed to delete quotations. */
  onDelete?: (quote: Quotation) => void;
}

/** Row menu: open, edit, share, move through statuses and delete. */
export const QuoteActionsMenu = ({
  quote,
  leadNames,
  onView,
  onStatusChange,
  onEdit,
  onDelete,
}: QuoteActionsMenuProps) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={`Actions for ${quote.quote_number}`}
          onClick={(event) => event.stopPropagation()}
        />
      }
    >
      <MoreHorizontal className="size-4" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
      {onView && (
        <DropdownMenuItem onClick={() => onView(quote)}>
          <Eye className="size-4" /> View and print
        </DropdownMenuItem>
      )}
      {onEdit && (
        <DropdownMenuItem onClick={() => onEdit(quote)}>
          <Pencil className="size-4" /> Edit
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onClick={() =>
          window.open(quoteWhatsAppUrl(quote, leadNames), "_blank", "noopener")
        }
      >
        <MessageCircle className="size-4" /> Share on WhatsApp
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {QUOTE_STATUSES.filter((s) => s.id !== quote.status).map((s) => (
        <DropdownMenuItem
          key={s.id}
          onClick={() => onStatusChange(quote, s.id)}
        >
          {STATUS_ACTION[s.id]}
        </DropdownMenuItem>
      ))}
      {onDelete && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => onDelete(quote)}
          >
            <Trash2 className="size-4" /> Delete
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  </DropdownMenu>
);
