-- Proforma and tax invoices, the client's TRN, and what each project has paid.
--
-- An invoice starts as a PROFORMA (a request for payment, GL-PI-2026-001).
-- When it is paid in full the server turns it into a TAX INVOICE with its own
-- number (GL-INV-2026-001) and keeps the proforma number as a reference.
-- Invoices saved before this migration were issued as tax invoices and stay so.

-- The first default labels the existing rows; new rows start as a proforma.
alter table public.invoices
  add column if not exists document_type text not null default 'tax',
  add column if not exists proforma_number text,
  add column if not exists tax_invoice_date date,
  add column if not exists client_trn text;
alter table public.invoices alter column document_type set default 'proforma';

alter table public.invoices
  drop constraint if exists invoices_document_type_check,
  add constraint invoices_document_type_check
    check (document_type in ('proforma', 'tax')
           and (document_type = 'tax' or proforma_number is not null)),
  drop constraint if exists invoices_client_trn_check,
  add constraint invoices_client_trn_check
    check (client_trn is null or client_trn ~ '^[0-9]{15}$');

create unique index if not exists invoices_tenant_proforma_key
  on public.invoices (tenant_id, proforma_number) where proforma_number is not null;

CREATE OR REPLACE FUNCTION public.crm_next_document_number(_kind text, _tenant_id bigint, _year text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  prefix text := case _tenant_id when 1 then 'GL' when 2 then 'AT' when 3 then 'CV' else 'GR' end;
  stem text := prefix || '-' || _kind || '-' || _year || '-';
  next_number integer;
begin
  if _kind not in ('QT', 'INV', 'PI') then
    raise exception 'Unknown document kind %', _kind;
  end if;
  perform pg_advisory_xact_lock(hashtext('document_number:' || _kind || ':' || _tenant_id || ':' || _year));
  if _kind = 'QT' then
    select coalesce(max(substring(q.quote_number from '([0-9]+)$')::integer), 0) + 1
      into next_number
    from public.quotations q
    where q.tenant_id = _tenant_id and q.quote_number like stem || '%';
  elsif _kind = 'PI' then
    -- A paid proforma takes a tax invoice number, so look at the number it had.
    select coalesce(max(substring(i.proforma_number from '([0-9]+)$')::integer), 0) + 1
      into next_number
    from public.invoices i
    where i.tenant_id = _tenant_id and i.proforma_number like stem || '%';
  else
    select coalesce(max(substring(i.invoice_number from '([0-9]+)$')::integer), 0) + 1
      into next_number
    from public.invoices i
    where i.tenant_id = _tenant_id and i.invoice_number like stem || '%';
  end if;
  return stem || lpad(next_number::text, 3, '0');
end;
$function$;

revoke all on function public.crm_next_document_number(text, bigint, text) from public, anon, authenticated;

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
    -- Every invoice starts as a proforma: a request for payment.
    new.document_type := 'proforma';
    new.tax_invoice_date := null;
    new.proforma_number := public.crm_next_document_number(
      'PI', new.tenant_id, to_char(new.issue_date, 'YYYY'));
    new.invoice_number := new.proforma_number;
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

-- The history also shows the change to a tax invoice and the client's TRN.
drop trigger if exists crm_invoices_audit on public.invoices;
create trigger crm_invoices_audit
  after insert or delete or update on public.invoices
  for each row execute function public.crm_record_audit(
    'invoice', 'invoice_id', 'invoice_number',
    'invoice_number,document_type,status,client_name,client_company,client_trn,client_phone,client_email,project_id,quotation_ref,issue_date,due_date,gross_amount,vat_rate,vat_amount,retention_rate,retention_amount,net_payable,amount_paid,balance_due,payment_method,payment_reference,payment_date,notes', '');

-- ---------------------------------------------------------------------------
-- Contract amount - paid = balance, and the payment due, for each project.
--
-- Contract amounts are before VAT, so the VAT inside each payment is left out
-- of "paid". The advance is compared with the contract amount when a lead is
-- converted, so it counts as entered. "payment_due" is what the client still
-- owes on invoices already sent, so it includes VAT.
--
-- Only projects of companies whose invoices the caller may see are listed: a
-- missing row means "not allowed", never "nothing paid".
-- ---------------------------------------------------------------------------
create or replace view public.project_payments
with (security_invoker = true) as
with readable as materialized (
  select t.id
  from public.tenants t
  where public.crm_is_admin()
     or (public.crm_is_tenant_member(t.id)
         and (public.crm_has_permission((select auth.uid()), 'invoices.list', t.id)
              or public.crm_has_permission((select auth.uid()), 'invoices.view', t.id)
              or public.crm_has_permission((select auth.uid()), 'invoices.show', t.id)))
), invoiced as (
  select i.project_id,
         sum(case when i.net_payable > 0
                  then round(i.amount_paid * (i.net_payable - i.vat_amount) / i.net_payable, 2)
                  else 0 end) as paid,
         sum(i.balance_due) as due,
         min(i.due_date) filter (where i.balance_due > 0) as next_due_date
  from public.invoices i
  where i.project_id is not null
  group by i.project_id
)
select p.id,
       p.tenant_id,
       coalesce(p.contract_value, 0) as contract_amount,
       coalesce(p.advance_amount, 0) as advance_paid,
       coalesce(v.paid, 0) as invoices_paid,
       coalesce(p.advance_amount, 0) + coalesce(v.paid, 0) as paid,
       coalesce(p.contract_value, 0) - coalesce(p.advance_amount, 0) - coalesce(v.paid, 0) as balance,
       coalesce(v.due, 0) as payment_due,
       v.next_due_date
from public.projects p
join readable r on r.id = p.tenant_id
left join invoiced v on v.project_id = p.id;

revoke all on public.project_payments from public, anon, authenticated;
grant select on public.project_payments to authenticated;

notify pgrst, 'reload schema';
