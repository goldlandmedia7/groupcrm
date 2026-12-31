import type { ReactNode } from "react";
import { todayInput } from "../misc/validation/fields";
import type { Project, ProjectPayments } from "../types";
import { formatProjectDate } from "./projectStatus";

const formatAED = (value: number) =>
  `AED ${new Intl.NumberFormat("en-AE", { maximumFractionDigits: 2 }).format(value)}`;

const Figure = ({
  label,
  value,
  detail,
  valueClass = "",
}: {
  label: string;
  value: string;
  detail?: ReactNode;
  valueClass?: string;
}) => (
  <div className="min-w-0 bg-card px-3 py-2.5 sm:px-4">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className={`text-base font-semibold tabular-nums ${valueClass}`}>
      {value}
    </dd>
    {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
  </div>
);

const dueDetail = (payments: ProjectPayments): ReactNode => {
  if (payments.payment_due <= 0 || !payments.next_due_date) {
    return "No unpaid invoices";
  }
  const date = formatProjectDate(payments.next_due_date);
  return payments.next_due_date < todayInput() ? (
    <span className="font-medium text-destructive">Overdue since {date}</span>
  ) : (
    `By ${date}, with VAT`
  );
};

const paidDetail = ({ advance_paid, invoices_paid }: ProjectPayments) =>
  advance_paid > 0 && invoices_paid > 0
    ? `Advance ${formatAED(advance_paid)} + invoices ${formatAED(invoices_paid)}`
    : "Before VAT";

/**
 * Contract amount - paid = balance, and the payment due now. People who may
 * not see invoices get the contract amount only.
 */
export const ProjectMoneySummary = ({
  project,
  payments,
}: {
  project: Project;
  payments?: ProjectPayments;
}) => {
  const contract = Number(project.contract_value) || 0;
  return (
    <dl
      aria-label="Contract and payments"
      className={`grid gap-px overflow-hidden rounded-lg border border-border bg-border ${
        payments ? "grid-cols-2 lg:grid-cols-4" : "max-w-xs grid-cols-1"
      }`}
    >
      <Figure
        label="Contract amount"
        value={contract > 0 ? formatAED(contract) : "Not set"}
        detail="Before VAT"
      />
      {payments && (
        <>
          <Figure
            label="Paid"
            value={formatAED(payments.paid)}
            detail={paidDetail(payments)}
          />
          <Figure
            label="Balance"
            value={contract > 0 ? formatAED(payments.balance) : "—"}
            detail={
              contract > 0 ? "Contract less paid" : "Set the contract amount"
            }
          />
          <Figure
            label="Payment due"
            value={formatAED(payments.payment_due)}
            detail={dueDetail(payments)}
          />
        </>
      )}
    </dl>
  );
};
