-- A tax invoice can be issued directly, as well as a proforma.
--
-- Until now every new invoice was forced to be a proforma, which became the
-- tax invoice only once paid in full. The person creating an invoice now
-- chooses: a PROFORMA (GL-PI-2026-001, as before) or a TAX INVOICE issued at
-- once with its own number (GL-INV-2026-001), dated its issue date. Leaving
-- the type out still makes a proforma. The number, the type and the tax date
-- still cannot be changed after the invoice is saved, and a paid proforma
-- still becomes a tax invoice by itself. Only crm_invoices_prepare changes.

CREATE OR REPLACE FUNCTION public.crm_invoices_prepare()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tenant_row record;
  today date := (now() at time zone 'Asia/Dubai')::date;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.issue_date := coalesce(new.issue_date, current_date);
    new.amount_paid := 0;
    new.payment_method := null;
    new.payment_reference := null;
    new.payment_date := null;
    if new.document_type = 'tax' then
      -- Issued straight away as a tax invoice, dated its issue date.
      new.proforma_number := null;
      new.tax_invoice_date := new.issue_date;
      new.invoice_number := public.crm_next_document_number(
        'INV', new.tenant_id, to_char(new.issue_date, 'YYYY'));
    else
      -- Otherwise it is a proforma: a request for payment.
      new.document_type := 'proforma';
      new.tax_invoice_date := null;
      new.proforma_number := public.crm_next_document_number(
        'PI', new.tenant_id, to_char(new.issue_date, 'YYYY'));
      new.invoice_number := new.proforma_number;
    end if;
    if new.gross_amount is null or new.gross_amount <= 0 then
      raise exception 'The invoice amount must be more than 0.' using errcode = '23514';
    end if;
  else
    new.invoice_number := old.invoice_number;
    new.document_type := old.document_type;
    new.proforma_number := old.proforma_number;
    new.tax_invoice_date := old.tax_invoice_date;
    new.tenant_id := old.tenant_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- Payments change only through crm_record_invoice_payment.
    if coalesce(current_setting('crm.recording_payment', true), '') <> 'on' then
      new.amount_paid := old.amount_paid;
      new.payment_method := old.payment_method;
      new.payment_reference := old.payment_reference;
      new.payment_date := old.payment_date;
    end if;
    -- Amounts are frozen once money has been received.
    if old.amount_paid > 0 then
      new.gross_amount := old.gross_amount;
      new.vat_rate := old.vat_rate;
      new.retention_rate := old.retention_rate;
    end if;
  end if;

  select t.slug, t.legal_name into tenant_row from public.tenants t where t.id = new.tenant_id;
  new.operating_company := tenant_row.slug;
  new.company_name := coalesce(tenant_row.legal_name, new.company_name);
  new.bank_iban := nullif(upper(regexp_replace(coalesce(new.bank_iban, ''), '\s', '', 'g')), '');

  new.client_trn := nullif(regexp_replace(coalesce(new.client_trn, ''), '\s', '', 'g'), '');

  new.vat_amount := round(new.gross_amount * new.vat_rate, 2);
  new.retention_amount := round(new.gross_amount * new.retention_rate, 2);
  new.net_payable := new.gross_amount + new.vat_amount - new.retention_amount;

  if new.amount_paid > new.net_payable then
    raise exception 'Payments (%) cannot exceed the amount payable (%).',
      new.amount_paid, new.net_payable using errcode = '23514';
  end if;
  new.balance_due := new.net_payable - new.amount_paid;
  new.status := case
    when new.net_payable > 0 and new.balance_due = 0 then 'paid'
    when new.due_date is not null and new.due_date < current_date then 'overdue'
    when new.amount_paid > 0 then 'partially_paid'
    else 'pending'
  end;
  -- Paid in full: the proforma becomes the tax invoice, with its own number.
  if new.status = 'paid' and new.document_type = 'proforma' then
    new.document_type := 'tax';
    new.tax_invoice_date := today;
    new.invoice_number := public.crm_next_document_number(
      'INV', new.tenant_id, to_char(today, 'YYYY'));
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.crm_invoices_prepare() from public, anon, authenticated;
