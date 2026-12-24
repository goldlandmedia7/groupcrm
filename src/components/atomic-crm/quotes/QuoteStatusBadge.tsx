import { CircleCheck, CircleX, PencilLine, Send } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  StatusBadge,
  type StatusMotion,
  type StatusTone,
} from "../misc/StatusBadge";
import { quoteStatusLabel, type QuoteStatus } from "./quoteStatus";

const STYLES: Record<
  QuoteStatus,
  { tone: StatusTone; icon: LucideIcon; motion: StatusMotion }
> = {
  draft: { tone: "neutral", icon: PencilLine, motion: "none" },
  sent: { tone: "info", icon: Send, motion: "waiting" },
  approved: { tone: "good", icon: CircleCheck, motion: "arrive" },
  rejected: { tone: "critical", icon: CircleX, motion: "none" },
};

export const QuoteStatusBadge = ({ status }: { status: QuoteStatus }) => {
  const style = STYLES[status] ?? STYLES.draft;
  return <StatusBadge label={quoteStatusLabel(status)} {...style} />;
};
