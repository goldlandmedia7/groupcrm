import { Link } from "react-router";
import { Banknote } from "lucide-react";
import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "../invoices/invoiceSchemas";
import type { Project } from "../types";

const formatAED = (value: number) =>
  new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    maximumFractionDigits: 2,
  }).format(value);

/** The advance that turned the lead into this project, with a link back. */
export const ProjectAdvanceSummary = ({ project }: { project: Project }) => {
  if (!project.advance_amount && !project.deal_id) return null;
  const method =
    PAYMENT_METHOD_LABELS[project.advance_method as PaymentMethod] ??
    project.advance_method;

  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <Banknote className="h-3.5 w-3.5 text-amber-600" />
      {project.advance_amount ? (
        <span>
          Advance{" "}
          <strong className="text-foreground">
            {formatAED(Number(project.advance_amount))}
          </strong>
          {project.advance_paid_on && ` received ${project.advance_paid_on}`}
          {method && ` by ${method}`}
          {project.advance_reference && ` (${project.advance_reference})`}
        </span>
      ) : null}
      {project.deal_id ? (
        <Link
          to={`/deals/${project.deal_id}/show`}
          className="text-primary hover:underline"
        >
          View original lead
        </Link>
      ) : null}
    </p>
  );
};
