-- Behaviour checks for proforma and tax invoices, the client's TRN and the
-- project payment totals (migrations 20261230220000, 20261231100000 and
-- 20270102100000).
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _r(label text primary key, id bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _r, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- A company admin and E sales of company 1; B company admin of company 2.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','E','B'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'pi-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Proforma'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'B' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case i.label when 'E' then 'sales' else 'company_admin' end),
       'active', true, now() - interval '2 days'
from _ids i;

do $$
declare p bigint;
begin
  insert into public.projects (tenant_id, name, contract_value, advance_amount)
  values (1, 'Proforma test villa', 100000, 20000) returning id into p;
  insert into _r values ('P', p);
end $$;

create or replace function pg_temp.rid(lbl text) returns bigint language sql as $$ select id from _r where label = lbl $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select uid from _ids where label = lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
create or replace function pg_temp.try(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok';
exception when others then return 'blocked: ' || sqlerrm; end $$;
create or replace function pg_temp.inv(col text) returns text language plpgsql as $$
declare v text;
begin
  execute format('select %I::text from public.invoices where id = $1', col) into v using pg_temp.rid('I');
  return v;
end $$;
create or replace function pg_temp.money(col text) returns text language plpgsql as $$
declare v text;
begin
  execute format('select %I::numeric(14,2)::text from public.project_payments where id = $1', col) into v using pg_temp.rid('P');
  return coalesce(v, 'no row');
end $$;

-- ---------- 1. A new invoice is a proforma unless a tax invoice is asked for ----------
select pg_temp.act('A');
select pg_temp.rec('a company admin creates an invoice', 'ok', pg_temp.try(format(
  'with i as (insert into public.invoices (tenant_id, client_name, client_trn, project_id, gross_amount, vat_rate, retention_rate, due_date, invoice_number, tax_invoice_date)
     values (1, %L, %L, %s, 10000, 0.05, 0.1, current_date + 30, %L, current_date) returning id)
   insert into _r select %L, id from i',
  'Test client', '1002 3456 7800 003', pg_temp.rid('P'), 'HACKED-1', 'I')));
select pg_temp.rec('with no type given it is a proforma', 'proforma', pg_temp.inv('document_type'));
select pg_temp.rec('it has a proforma number', 'true', (pg_temp.inv('invoice_number') ~ '^GL-PI-[0-9]{4}-[0-9]{3,}$')::text);
select pg_temp.rec('it has no tax invoice date', null, pg_temp.inv('tax_invoice_date'));
select pg_temp.rec('the client TRN is saved without spaces', '100234567800003', pg_temp.inv('client_trn'));
select pg_temp.rec('a wrong client TRN is refused', 'blocked', pg_temp.try(format(
  'update public.invoices set client_trn = %L where id = %s', '12345', pg_temp.rid('I'))));
select pg_temp.rec('nobody can turn it into a tax invoice by hand', 'ok', pg_temp.try(format(
  'update public.invoices set document_type = %L, invoice_number = %L, proforma_number = null where id = %s', 'tax', 'HACKED-2', pg_temp.rid('I'))));
select pg_temp.rec('so it is still a proforma', 'proforma', pg_temp.inv('document_type'));
select pg_temp.rec('the number did not change', pg_temp.inv('proforma_number'), pg_temp.inv('invoice_number'));
select pg_temp.rec('a tax invoice can be issued directly', 'ok', pg_temp.try(format(
  'with i as (insert into public.invoices (tenant_id, client_name, gross_amount, vat_rate, retention_rate, issue_date, due_date, document_type, invoice_number, proforma_number, tax_invoice_date)
     values (1, %L, 5000, 0.05, 0, current_date - 1, current_date + 30, %L, %L, %L, current_date + 5) returning id)
   insert into _r select %L, id from i',
  'Direct client', 'tax', 'HACKED-3', 'HACKED-4', 'T')));
select pg_temp.rec('it is a tax invoice', 'tax',
  (select document_type from public.invoices where id = pg_temp.rid('T')));
select pg_temp.rec('with a tax invoice number, not the one sent', 'true',
  (select (invoice_number ~ '^GL-INV-[0-9]{4}-[0-9]{3,}$')::text from public.invoices where id = pg_temp.rid('T')));
select pg_temp.rec('and no proforma number', null,
  (select proforma_number from public.invoices where id = pg_temp.rid('T')));
select pg_temp.rec('dated its issue date', (current_date - 1)::text,
  (select tax_invoice_date::text from public.invoices where id = pg_temp.rid('T')));
select pg_temp.rec('an edit that asks for a proforma is accepted', 'ok', pg_temp.try(format(
  'update public.invoices set document_type = %L where id = %s', 'proforma', pg_temp.rid('T'))));
select pg_temp.rec('but it stays a tax invoice', 'tax',
  (select document_type from public.invoices where id = pg_temp.rid('T')));

-- ---------- 2. Project totals before payment ----------
select pg_temp.rec('contract amount', '100000.00', pg_temp.money('contract_amount'));
select pg_temp.rec('the advance counts as paid', '20000.00', pg_temp.money('paid'));
select pg_temp.rec('balance is contract less paid', '80000.00', pg_temp.money('balance'));
select pg_temp.rec('payment due is the open invoice with VAT, less retention', '9500.00', pg_temp.money('payment_due'));

-- ---------- 3. Part payment, then paid in full ----------
select pg_temp.rec('a part payment is recorded', 'ok', pg_temp.try(format(
  'select public.crm_record_invoice_payment(%s, 1900, %L, %L, current_date)', pg_temp.rid('I'), 'cash', 'TEST-1')));
select pg_temp.rec('a part-paid invoice stays a proforma', 'proforma', pg_temp.inv('document_type'));
select pg_temp.rec('paid leaves out the VAT of the payment', '21800.00', pg_temp.money('paid'));
select pg_temp.rec('paid with VAT is the money received', '21900.00', pg_temp.money('paid_with_vat'));
select pg_temp.rec('payment due goes down by the payment', '7600.00', pg_temp.money('payment_due'));
select pg_temp.rec('the rest is recorded', 'ok', pg_temp.try(format(
  'select public.crm_record_invoice_payment(%s, 7600, %L, %L, current_date)', pg_temp.rid('I'), 'cash', 'TEST-2')));
select pg_temp.rec('paid in full makes it a tax invoice', 'tax', pg_temp.inv('document_type'));
select pg_temp.rec('with a tax invoice number', 'true', (pg_temp.inv('invoice_number') ~ '^GL-INV-[0-9]{4}-[0-9]{3,}$')::text);
select pg_temp.rec('that keeps its proforma number', 'true', (pg_temp.inv('proforma_number') ~ '^GL-PI-')::text);
select pg_temp.rec('dated today in Dubai', (now() at time zone 'Asia/Dubai')::date::text, pg_temp.inv('tax_invoice_date'));
select pg_temp.rec('nothing is due any more', '0.00', pg_temp.money('payment_due'));
select pg_temp.rec('paid with VAT counts the whole invoice', '29500.00', pg_temp.money('paid_with_vat'));
select pg_temp.rec('retention stays in the balance', '71000.00', pg_temp.money('balance'));
create temp table _tax on commit drop as select pg_temp.inv('invoice_number') as number;
select pg_temp.rec('a tax invoice can still be edited', 'ok', pg_temp.try(format(
  'update public.invoices set notes = %L where id = %s', 'Thank you', pg_temp.rid('I'))));
select pg_temp.rec('and keeps its number', (select number from _tax), pg_temp.inv('invoice_number'));
select pg_temp.rec('the next proforma does not reuse the number', 'ok', pg_temp.try(
  'insert into public.invoices (tenant_id, client_name, gross_amount, due_date) values (1, ''Second client'', 100, current_date + 30)'));
select pg_temp.done();

-- ---------- 4. Who sees the totals ----------
select pg_temp.act('E');
select pg_temp.rec('sales, who cannot see invoices, gets no totals', '0',
  (select count(*)::text from public.project_payments));
select pg_temp.done();
select pg_temp.act('B');
select pg_temp.rec('another company sees no totals of this one', 'no row', pg_temp.money('paid'));
select pg_temp.done();
select pg_temp.rec('signed-out visitors cannot read the totals', 'false',
  has_table_privilege('anon', 'public.project_payments', 'select')::text);
select pg_temp.rec('the totals follow the row rules of the caller', 'true',
  (select ('security_invoker=true' = any(reloptions))::text from pg_class where oid = 'public.project_payments'::regclass));
select pg_temp.rec('the change to a tax invoice is in the history', '1', (
  select count(*)::text from public.user_access_audit_events
   where action = 'invoice.updated' and details ->> 'invoice_id' = pg_temp.rid('I')::text
     and details -> 'changes' ? 'document_type'));

-- One TAP line per recorded check.
select ok(
  actual is not distinct from expected or (expected = 'blocked' and actual like 'blocked%'),
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
