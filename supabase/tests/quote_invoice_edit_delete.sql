-- Behaviour checks for editing and deleting quotations and invoices
-- (migration 20261223140000): who may edit or delete, quotations that are
-- approved or invoiced, invoices with payments, and the audit trail.
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _r(label text primary key, id bigint, ref text) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _r, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- S super admin, A company admin and E sales of company 1;
-- X super admin of company 2.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['S','A','E','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'qi-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Finance'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'X' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case i.label when 'S' then 'super_admin' when 'X' then 'super_admin'
                       when 'A' then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days'
from _ids i;

-- Quotations: a draft, an approved one, and a sent one that has been invoiced.
do $$
declare lbl text; st text; q record;
begin
  foreach lbl in array array['Qd','Qa','Qi'] loop
    st := case lbl when 'Qa' then 'approved' when 'Qi' then 'sent' else 'draft' end;
    insert into public.quotations (tenant_id, client_name, status, line_items, valid_until)
    values (1, 'Test Client ' || lbl, st,
            '[{"description":"Fit-out works","quantity":1,"unit_price":1000}]'::jsonb,
            current_date + 30)
    returning id, quote_number into q;
    insert into _r values (lbl, q.id, q.quote_number);
  end loop;
end $$;

-- Invoices: unpaid, one with a payment row, one with an amount paid; plus
-- the invoice that references Qi.
do $$
declare lbl text; inv bigint;
begin
  foreach lbl in array array['Iu','Ip','Ia','Iq'] loop
    insert into public.invoices (tenant_id, client_name, client_company, gross_amount, vat_rate, retention_rate, due_date, quotation_ref)
    values (1, 'Test Client ' || lbl, 'Test Co', 1000, 0.05, 0, current_date + 30,
            case when lbl = 'Iq' then (select ref from _r where label = 'Qi') end)
    returning id into inv;
    insert into _r values (lbl, inv, null);
  end loop;
end $$;
insert into public.invoice_payments (invoice_id, tenant_id, amount, method, reference, paid_on, created_by)
values ((select id from _r where label = 'Ip'), 1, 100, 'bank_transfer', 'TEST-REF-1', current_date, (select uid from _ids where label = 'A'));
select set_config('crm.recording_payment', 'on', true);
update public.invoices set amount_paid = 100 where id = (select id from _r where label = 'Ia');
select set_config('crm.recording_payment', '', true);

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
-- Deletes one row as the current person; 'ok' only if a row went.
create or replace function pg_temp.del(tbl text, lbl text) returns text language plpgsql as $$
declare n int;
begin
  execute format('delete from public.%I where id = $1', tbl) using pg_temp.rid(lbl);
  get diagnostics n = row_count;
  return case when n = 1 then 'ok' else 'not allowed' end;
exception when others then return 'blocked: ' || sqlerrm; end $$;
create or replace function pg_temp.exists_row(tbl text, lbl text) returns text language plpgsql as $$
declare found boolean;
begin
  execute format('select exists (select 1 from public.%I where id = $1)', tbl) into found using pg_temp.rid(lbl);
  return found::text;
end $$;

-- ---------- 1. Editing quotations ----------
select pg_temp.act('E');
select pg_temp.rec('sales edits a draft quotation', 'ok', pg_temp.try(format(
  'update public.quotations set client_name = %L, line_items = %L::jsonb where id = %s',
  'Renamed Client', '[{"description":"Fit-out works","quantity":2,"unit_price":1000}]', pg_temp.rid('Qd'))));
select pg_temp.rec('totals are recomputed on edit', '2100.00',
  (select total_amount::text from public.quotations where id = pg_temp.rid('Qd')));
select pg_temp.rec('the quotation number never changes', (select ref from _r where label = 'Qd'), (
  select pg_temp.try(format('update public.quotations set quote_number = %L where id = %s', 'HACKED-1', pg_temp.rid('Qd')))
  || '' || '' ) ::text);
update _out set actual = (select quote_number from public.quotations where id = pg_temp.rid('Qd'))
 where check_name = 'the quotation number never changes';
select pg_temp.rec('an invoiced quotation keeps its prices', 'blocked', pg_temp.try(format(
  'update public.quotations set line_items = %L::jsonb where id = %s',
  '[{"description":"Fit-out works","quantity":1,"unit_price":5000}]', pg_temp.rid('Qi'))));
select pg_temp.rec('an invoiced quotation can still change its notes', 'ok', pg_temp.try(format(
  'update public.quotations set notes = %L where id = %s', 'Updated terms', pg_temp.rid('Qi'))));
select pg_temp.rec('an invoiced quotation can still change status', 'ok', pg_temp.try(format(
  'update public.quotations set status = %L where id = %s', 'approved', pg_temp.rid('Qi'))));

-- ---------- 2. Deleting quotations ----------
select pg_temp.rec('sales cannot delete a quotation', 'not allowed', pg_temp.del('quotations', 'Qd'));
select pg_temp.done();
select pg_temp.act('A');
select pg_temp.rec('a company admin cannot delete a quotation', 'not allowed', pg_temp.del('quotations', 'Qd'));
select pg_temp.done();
select pg_temp.act('X');
select pg_temp.rec('another company''s super admin cannot delete it', 'not allowed', pg_temp.del('quotations', 'Qd'));
select pg_temp.done();
select pg_temp.act('S');
select pg_temp.rec('the super admin deletes a draft quotation', 'ok', pg_temp.del('quotations', 'Qd'));
select pg_temp.rec('an approved quotation cannot be deleted', 'blocked', pg_temp.del('quotations', 'Qa'));
select pg_temp.rec('it can be marked rejected', 'ok', pg_temp.try(format(
  'update public.quotations set status = %L where id = %s', 'rejected', pg_temp.rid('Qa'))));
select pg_temp.rec('and then deleted', 'ok', pg_temp.del('quotations', 'Qa'));
select pg_temp.rec('an invoiced quotation cannot be deleted', 'blocked', pg_temp.del('quotations', 'Qi'));
select pg_temp.done();
select pg_temp.rec('the delete is in the audit log', '1', (
  select count(*)::text from public.user_access_audit_events
   where action = 'quotation.deleted' and details ->> 'quotation_id' = pg_temp.rid('Qd')::text
     and actor_user_id = (select uid from _ids where label = 'S')));

-- ---------- 3. Editing and deleting invoices ----------
select pg_temp.act('A');
select pg_temp.rec('a company admin edits an invoice', 'ok', pg_temp.try(format(
  'update public.invoices set notes = %L, gross_amount = 2000 where id = %s', 'Revised', pg_temp.rid('Iu'))));
select pg_temp.rec('the amounts are recomputed', '2100.00',
  (select net_payable::text from public.invoices where id = pg_temp.rid('Iu')));
select pg_temp.rec('a company admin cannot delete an invoice', 'not allowed', pg_temp.del('invoices', 'Iu'));
select pg_temp.done();
select pg_temp.act('E');
select pg_temp.rec('sales cannot edit an invoice', '0', (
  select pg_temp.try(format('update public.invoices set notes = %L where id = %s', 'x', pg_temp.rid('Iu')))
  ) || '');
update _out set actual = (select count(*)::text from public.invoices where id = pg_temp.rid('Iu') and notes = 'x')
 where check_name = 'sales cannot edit an invoice';
select pg_temp.done();
select pg_temp.act('S');
select pg_temp.rec('an invoice with a payment cannot be deleted', 'blocked', pg_temp.del('invoices', 'Ip'));
select pg_temp.rec('an invoice with an amount paid cannot be deleted', 'blocked', pg_temp.del('invoices', 'Ia'));
select pg_temp.rec('the super admin deletes an unpaid invoice', 'ok', pg_temp.del('invoices', 'Iu'));
select pg_temp.done();
select pg_temp.rec('the payment is kept', 'true', (
  select exists (select 1 from public.invoice_payments where invoice_id = pg_temp.rid('Ip'))::text));
select pg_temp.rec('the invoice delete is in the audit log', '1', (
  select count(*)::text from public.user_access_audit_events
   where action = 'invoice.deleted' and details ->> 'invoice_id' = pg_temp.rid('Iu')::text));
select pg_temp.rec('guard functions cannot be called directly', 'false',
  has_function_privilege('authenticated', 'public.crm_quotations_guard_change()', 'execute')::text);

-- One TAP line per recorded check.
select ok(
  actual = expected or (expected = 'blocked' and actual like 'blocked%'),
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
