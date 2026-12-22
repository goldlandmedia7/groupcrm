import { Badge } from "@/components/ui/badge";
import { quoteStatusLabel, type QuoteStatus } from "./quoteStatus";

const STYLES: Record<QuoteStatus, { badge: string; dot: string }> = {
  draft: { badge: "text-muted-foreground", dot: "bg-muted-foreground/60" },
  sent: {
    badge: "bg-blue-500/10 text-blue-600 border-blue-500/30 dark:text-blue-400",
    dot: "bg-blue-500",
  },
  approved: {
    badge:
      "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:text-emerald-400",
    dot: "bg-emerald-500",
  },
  rejected: {
    badge: "bg-red-500/10 text-red-600 border-red-500/30 dark:text-red-400",
    dot: "bg-red-500",
  },
};

export const QuoteStatusBadge = ({ status }: { status: QuoteStatus }) => {
  const style = STYLES[status] ?? STYLES.draft;
  return (
    <Badge variant="outline" className={`gap-1.5 font-medium ${style.badge}`}>
      <span className={`size-1.5 rounded-full ${style.dot}`} aria-hidden />
      {quoteStatusLabel(status)}
    </Badge>
  );
};
