-- Quotations and invoices: make the tables match the screens and let the
-- database own the numbers.
--
-- The quote and invoice screens sent ~30 fields while the tables had ~14, so
-- every create failed (both tables were still empty on QA). Document numbers
-- were random three-digit numbers made in the browser, totals were computed
-- only in the browser, and "record payment" overwrote the invoice with any
-- amount, including more than was owed.
--
-- This migration:
--   * adds the missing columns;
--   * assigns GL-QT-2026-001 / GL-INV-2026-001 numbers per company and year;
--   * recomputes line totals, VAT, retention, net payable, balance and status
--     on every write, and rejects impossible values;
--   * records payments in invoice_payments through crm_record_invoice_payment,
--     which refuses overpayment, future dates and blank references.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.quotations
  add column if not exists operating_company text,
  add column if not exists company_name text,
  add column if not exists trn_number text,
  add column if not exists client_phone text,
  add column if not exists client_email text,
  add column if not exists deal_id bigint references public.deals(id) on delete set null,
  add column if not exists project_name text,
  add column if not exists issue_date date not null default current_date,
  add column if not exists currency text not null default 'AED',
  add column if not exists line_items jsonb not null default '[]'::jsonb,
  add column if not exists subtotal numeric(14,2) not null default 0,
  add column if not exists vat_rate numeric(5,4) not null default 0.05,
  add column if not exists vat_amount numeric(14,2) not null default 0,
  add column if not exists payment_milestones jsonb not null default '[]'::jsonb,
  add column if not exists notes text,
  add column if not exists created_by uuid default auth.uid(),
  add column if not exists creator_name text;

alter table public.invoices
  add column if not exists operating_company text,
  add column if not exists company_name text,
  add column if not exists trn_number text,
  add column if not exists quotation_ref text,
  add column if not exists project_id bigint references public.projects(id) on delete set null,
  add column if not exists client_phone text,
  add column if not exists client_email text,
  add column if not exists currency text not null default 'AED',
  add column if not exists gross_amount numeric(14,2) not null default 0,
  add column if not exists vat_rate numeric(5,4) not null default 0.05,
  add column if not exists vat_amount numeric(14,2) not null default 0,
  add column if not exists retention_rate numeric(5,4) not null default 0,
  add column if not exists payment_method text,
  add column if not exists payment_reference text,
  add column if not exists payment_date date,
  add column if not exists bank_name text,
  add column if not exists bank_iban text,
  add column if not exists notes text,
  add column if not exists created_by uuid default auth.uid(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.invoices
  alter column net_payable type numeric(14,2),
  alter column amount_paid type numeric(14,2),
  alter column balance_due type numeric(14,2),
  alter column retention_amount type numeric(14,2),
  alter column net_payable set default 0,
  alter column amount_paid set default 0,
  alter column balance_due set default 0,
  alter column retention_amount set default 0,
  alter column issue_date set default current_date,
  alter column status set default 'pending';

alter table public.quotations
  alter column total_amount type numeric(14,2),
  alter column status set default 'draft',
  alter column total_amount set default 0;

-- ---------------------------------------------------------------------------
-- Constraints (both tables are empty on QA, so they validate immediately)
-- ---------------------------------------------------------------------------

alter table public.quotations
  drop constraint if exists quotations_status_check,
  add constraint quotations_status_check
    check (status in ('draft', 'sent', 'approved', 'rejected')),
  drop constraint if exists quotations_amounts_check,
  add constraint quotations_amounts_check
    check (subtotal >= 0 and vat_amount >= 0 and total_amount >= 0
           and vat_rate between 0 and 1),
  drop constraint if exists quotations_dates_check,
  add constraint quotations_dates_check
    check (valid_until is null or valid_until >= issue_date),
  drop constraint if exists quotations_client_check,
  add constraint quotations_client_check
    check (length(btrim(coalesce(client_name, ''))) between 1 and 200);

alter table public.invoices
  drop constraint if exists invoices_status_check,
  add constraint invoices_status_check
    check (status in ('pending', 'partially_paid', 'paid', 'overdue')),
  drop constraint if exists invoices_amounts_check,
  add constraint invoices_amounts_check
    check (gross_amount >= 0 and vat_amount >= 0 and retention_amount >= 0
           and net_payable >= 0 and amount_paid >= 0
           and amount_paid <= net_payable
           and balance_due = net_payable - amount_paid
           and vat_rate between 0 and 1 and retention_rate between 0 and 0.5),
  drop constraint if exists invoices_dates_check,
  add constraint invoices_dates_check
    check (due_date is null or due_date >= issue_date),
  drop constraint if exists invoices_trn_check,
  add constraint invoices_trn_check
    check (trn_number is null or trn_number ~ '^[0-9]{15}$'),
  drop constraint if exists invoices_iban_check,
  add constraint invoices_iban_check
    check (bank_iban is null or bank_iban ~ '^AE[0-9]{21}$'),
  drop constraint if exists invoices_client_check,
  add constraint invoices_client_check
    check (length(btrim(coalesce(client_name, ''))) between 1 and 200);

create unique index if not exists quotations_tenant_number_key
  on public.quotations (tenant_id, quote_number) where quote_number is not null;
create unique index if not exists invoices_tenant_number_key
  on public.invoices (tenant_id, invoice_number) where invoice_number is not null;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

-- Next document number for a company and year, e.g. GL-INV-2026-004.
-- Callers hold an advisory lock for (kind, tenant, year) until commit.
create or replace function public.crm_next_document_number(
  _kind text, _tenant_id bigint, _year text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  prefix text := case _tenant_id when 1 then 'GL' when 2 then 'AT' when 3 then 'CV' else 'GR' end;
  stem text := prefix || '-' || _kind || '-' || _year || '-';
  next_number integer;
begin
  if _kind not in ('QT', 'INV') then
    raise exception 'Unknown document kind %', _kind;
  end if;
  perform pg_advisory_xact_lock(hashtext('document_number:' || _kind || ':' || _tenant_id || ':' || _year));
  if _kind = 'QT' then
    select coalesce(max(substring(q.quote_number from '([0-9]+)$')::integer), 0) + 1
      into next_number
    from public.quotations q
    where q.tenant_id = _tenant_id and q.quote_number like stem || '%';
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

-- ---------------------------------------------------------------------------
-- Quotations: numbering, issuer details and server-side totals
-- ---------------------------------------------------------------------------

create or replace function public.crm_quotations_prepare()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  tenant_row record;
  line jsonb;
  lines jsonb := '[]'::jsonb;
  qty numeric;
  price numeric;
  line_total numeric;
  running numeric := 0;
  milestone jsonb;
  milestones jsonb := '[]'::jsonb;
  pct_total numeric := 0;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.creator_name := coalesce(public.crm_person_name(new.created_by), new.creator_name);
    new.issue_date := coalesce(new.issue_date, current_date);
    -- Always server-assigned: the browser used to invent random numbers.
    new.quote_number := public.crm_next_document_number(
      'QT', new.tenant_id, to_char(new.issue_date, 'YYYY'));
  else
    -- Identity of a quotation never changes after it is created.
    new.quote_number := old.quote_number;
    new.tenant_id := old.tenant_id;
    new.created_by := old.created_by;
    new.creator_name := old.creator_name;
    new.created_at := old.created_at;
  end if;

  select t.slug, t.legal_name into tenant_row from public.tenants t where t.id = new.tenant_id;
  new.operating_company := tenant_row.slug;
  new.company_name := coalesce(tenant_row.legal_name, new.company_name);

  if new.trn_number is not null and new.trn_number !~ '^[0-9]{15}$' then
    raise exception 'The company TRN must be 15 digits.' using errcode = '23514';
  end if;

  if jsonb_typeof(new.line_items) <> 'array' or jsonb_array_length(new.line_items) = 0 then
    raise exception 'A quotation needs at least one line item.' using errcode = '23514';
  end if;
  if jsonb_array_length(new.line_items) > 200 then
    raise exception 'A quotation can have at most 200 line items.' using errcode = '23514';
  end if;

  for line in select value from jsonb_array_elements(new.line_items) loop
    if length(btrim(coalesce(line->>'description', ''))) = 0 then
      raise exception 'Every line item needs a description.' using errcode = '23514';
    end if;
    begin
      qty := (line->>'quantity')::numeric;
      price := (line->>'unit_price')::numeric;
    exception when others then
      raise exception 'Line item quantity and price must be numbers.' using errcode = '23514';
    end;
    if qty is null or qty <= 0 then
      raise exception 'Line item quantity must be more than 0.' using errcode = '23514';
    end if;
    if price is null or price < 0 then
      raise exception 'Line item price cannot be negative.' using errcode = '23514';
    end if;
    line_total := round(qty * price, 2);
    running := running + line_total;
    lines := lines || jsonb_build_array(line || jsonb_build_object('total', line_total));
  end loop;

  new.line_items := lines;
  new.subtotal := running;
  new.vat_rate := coalesce(new.vat_rate, 0.05);
  new.vat_amount := round(running * new.vat_rate, 2);
  new.total_amount := new.subtotal + new.vat_amount;

  if jsonb_typeof(coalesce(new.payment_milestones, '[]'::jsonb)) <> 'array' then
    raise exception 'Payment milestones must be a list.' using errcode = '23514';
  end if;
  for milestone in select value from jsonb_array_elements(coalesce(new.payment_milestones, '[]'::jsonb)) loop
    pct_total := pct_total + coalesce((milestone->>'percentage')::numeric, 0);
    milestones := milestones || jsonb_build_array(milestone || jsonb_build_object(
      'amount', round(new.total_amount * coalesce((milestone->>'percentage')::numeric, 0) / 100, 2)));
  end loop;
  if jsonb_array_length(milestones) > 0 and pct_total <> 100 then
    raise exception 'Payment milestones must add up to 100%%.' using errcode = '23514';
  end if;
  new.payment_milestones := milestones;
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.crm_quotations_prepare() from public, anon, authenticated;

drop trigger if exists crm_quotations_10_prepare on public.quotations;
create trigger crm_quotations_10_prepare
  before insert or update on public.quotations
  for each row execute function public.crm_quotations_prepare();

-- ---------------------------------------------------------------------------
-- Invoices: numbering, issuer details, amounts, balance and status
-- ---------------------------------------------------------------------------

create or replace function public.crm_invoices_prepare()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  tenant_row record;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.issue_date := coalesce(new.issue_date, current_date);
    new.amount_paid := 0;
    new.payment_method := null;
    new.payment_reference := null;
    new.payment_date := null;
    new.invoice_number := public.crm_next_document_number(
      'INV', new.tenant_id, to_char(new.issue_date, 'YYYY'));
    if new.gross_amount is null or new.gross_amount <= 0 then
      raise exception 'The invoice amount must be more than 0.' using errcode = '23514';
    end if;
  else
    new.invoice_number := old.invoice_number;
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
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.crm_invoices_prepare() from public, anon, authenticated;

drop trigger if exists crm_invoices_10_prepare on public.invoices;
create trigger crm_invoices_10_prepare
  before insert or update on public.invoices
  for each row execute function public.crm_invoices_prepare();

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------

create table if not exists public.invoice_payments (
  id bigint generated by default as identity primary key,
  invoice_id bigint not null references public.invoices(id) on delete cascade,
  tenant_id bigint not null references public.tenants(id),
  amount numeric(14,2) not null check (amount > 0),
  method text not null check (method in ('bank_transfer', 'cheque', 'card', 'cash')),
  reference text not null check (length(btrim(reference)) between 1 and 80),
  bank_name text check (bank_name is null or length(bank_name) <= 120),
  paid_on date not null,
  notes text check (notes is null or length(notes) <= 1000),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists invoice_payments_invoice_idx on public.invoice_payments (invoice_id);
create index if not exists invoice_payments_tenant_idx on public.invoice_payments (tenant_id);

alter table public.invoice_payments enable row level security;

drop policy if exists invoice_payments_read on public.invoice_payments;
create policy invoice_payments_read on public.invoice_payments
  for select to authenticated
  using (
    public.crm_is_admin()
    or (public.crm_is_tenant_member(tenant_id)
        and (public.crm_has_permission((select auth.uid()), 'invoices.list', tenant_id)
             or public.crm_has_permission((select auth.uid()), 'invoices.view', tenant_id)
             or public.crm_has_permission((select auth.uid()), 'invoices.show', tenant_id)))
  );

revoke all on public.invoice_payments from anon, authenticated;
grant select on public.invoice_payments to authenticated;

create or replace function public.crm_record_invoice_payment(
  _invoice_id bigint,
  _amount numeric,
  _method text,
  _reference text,
  _paid_on date,
  _bank_name text default null,
  _notes text default null)
returns public.invoices
language plpgsql
security definer
set search_path to ''
as $function$
declare
  caller uuid := auth.uid();
  inv public.invoices;
begin
  if caller is null then
    raise exception 'Sign in to record payments.' using errcode = '42501';
  end if;

  select * into inv from public.invoices where id = _invoice_id for update;
  if not found then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;
  if not (public.crm_is_admin()
          or (public.crm_is_tenant_member(inv.tenant_id)
              and public.crm_has_permission(caller, 'invoices.edit', inv.tenant_id))) then
    raise exception 'You do not have permission to record payments for this company.'
      using errcode = '42501';
  end if;

  if _amount is null or _amount <= 0 then
    raise exception 'The payment amount must be more than 0.' using errcode = '23514';
  end if;
  if round(_amount, 2) <> _amount then
    raise exception 'The payment amount can have at most 2 decimal places.' using errcode = '23514';
  end if;
  if _amount > inv.balance_due then
    raise exception 'The payment (%) is more than the balance due (%).', _amount, inv.balance_due
      using errcode = '23514';
  end if;
  if _method is null or _method not in ('bank_transfer', 'cheque', 'card', 'cash') then
    raise exception 'Choose a valid payment method.' using errcode = '23514';
  end if;
  if length(btrim(coalesce(_reference, ''))) = 0 then
    raise exception 'Enter the payment reference.' using errcode = '23514';
  end if;
  if _paid_on is null or _paid_on > current_date or _paid_on < inv.issue_date - 365 then
    raise exception 'Enter a valid payment date (not in the future).' using errcode = '23514';
  end if;

  insert into public.invoice_payments
    (invoice_id, tenant_id, amount, method, reference, bank_name, paid_on, notes, created_by)
  values
    (inv.id, inv.tenant_id, _amount, _method, btrim(_reference),
     nullif(btrim(coalesce(_bank_name, '')), ''), _paid_on,
     nullif(btrim(coalesce(_notes, '')), ''), caller);

  perform set_config('crm.recording_payment', 'on', true);
  update public.invoices
     set amount_paid = amount_paid + _amount,
         payment_method = _method,
         payment_reference = btrim(_reference),
         payment_date = _paid_on
   where id = inv.id
  returning * into inv;
  perform set_config('crm.recording_payment', 'off', true);

  return inv;
end;
$function$;

revoke all on function public.crm_record_invoice_payment(bigint, numeric, text, text, date, text, text) from public, anon;
grant execute on function public.crm_record_invoice_payment(bigint, numeric, text, text, date, text, text) to authenticated;

-- Live updates for the finance screens.
do $$
declare
  t text;
begin
  foreach t in array array['invoices', 'quotations', 'invoice_payments'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
