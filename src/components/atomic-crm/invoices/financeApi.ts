import { getSupabaseClient } from "../providers/supabase/supabase";
import type { Invoice } from "../types";
import type { PaymentInput } from "./invoiceSchemas";

/**
 * Records a payment through the database function, which locks the invoice,
 * refuses overpayment and updates the balance and status in one step.
 */
export const recordInvoicePayment = async (
  invoiceId: Invoice["id"],
  payment: PaymentInput,
): Promise<Invoice> => {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_record_invoice_payment",
    {
      _invoice_id: Number(invoiceId),
      _amount: payment.amount,
      _method: payment.method,
      _reference: payment.reference,
      _paid_on: payment.paidOn,
      _bank_name: payment.bankName || null,
      _notes: payment.notes || null,
    },
  );
  if (error) throw new Error(error.message);
  return data as Invoice;
};

/** Company TRN and bank used on that company's most recent invoice. */
export const lastIssuerDetails = async (
  tenantId: number,
): Promise<{ trn_number: string; bank_name: string; bank_iban: string }> => {
  const { data, error } = await getSupabaseClient()
    .from("invoices")
    .select("trn_number,bank_name,bank_iban")
    .eq("tenant_id", tenantId)
    .not("trn_number", "is", null)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return {
    trn_number: data?.trn_number ?? "",
    bank_name: data?.bank_name ?? "",
    bank_iban: data?.bank_iban ?? "",
  };
};
