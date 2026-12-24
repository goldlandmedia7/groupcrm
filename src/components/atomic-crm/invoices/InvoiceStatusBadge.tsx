import { CircleCheck, Clock, PieChart, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  StatusBadge,
  type StatusMotion,
  type StatusTone,
} from "../misc/StatusBadge";
import type { Invoice } from "../types";

type InvoiceStatus = Invoice["status"];

const STYLES: Record<
  InvoiceStatus,
  { label: string; tone: StatusTone; icon: LucideIcon; motion: StatusMotion }
> = {
  pending: {
    label: "Pending",
    tone: "warning",
    icon: Clock,
    motion: "waiting",
  },
  partially_paid: {
    label: "Partially paid",
    tone: "info",
    icon: PieChart,
    motion: "none",
  },
  paid: { label: "Paid", tone: "good", icon: CircleCheck, motion: "arrive" },
  overdue: {
    label: "Overdue",
    tone: "critical",
    icon: TriangleAlert,
    motion: "alert",
  },
};

export const InvoiceStatusBadge = ({
  status,
  className,
}: {
  status: InvoiceStatus;
  className?: string;
}) => {
  const style = STYLES[status] ?? STYLES.pending;
  return <StatusBadge className={className} {...style} />;
};
