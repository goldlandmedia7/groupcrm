-- Quotation numbers typed in by hand (migration 20261224130000). Creates
-- throwaway users and rolls everything back. pgTAP output; runs under
-- `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _q(label text primary key, id bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _q, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- A: sales in company 1. D: sales in company 2.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','D'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'number-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false
 where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'D' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key = 'sales'),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
create or replace function pg_temp.try(lbl text, sql text) returns text language plpgsql as $$
declare outcome text;
begin
  perform pg_temp.act(lbl);
  begin
    execute sql;
    outcome := 'ok';
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.done();
  return outcome;
end $$;
-- Creates a quotation as lbl in a company with the given number (null: none
-- sent) and stores its id under name.
create or replace function pg_temp.quote(lbl text, tenant int, name text, num text)
returns text language plpgsql as $$
begin
  return pg_temp.try(lbl, format($q$
    with q as (
      insert into public.quotations (tenant_id, quote_number, client_name, status, currency, line_items, payment_milestones)
      values (%s, %L, 'Number test client', 'draft', 'AED',
              '[{"id":"l1","description":"Service charge","unit":"L.S.","quantity":1,"unit_price":1000}]',
              '[]'::jsonb)
      returning id)
    insert into _q select %L, id from q$q$, tenant, num, name));
end $$;
create or replace function pg_temp.num(name text) returns text language sql as $$
  select q.quote_number from public.quotations q join _q on _q.id = q.id where _q.label = name $$;
create or replace function pg_temp.renumber(lbl text, name text, num text) returns text language plpgsql as $$
begin
  return pg_temp.try(lbl, format(
    'update public.quotations set quote_number = %L where id = (select id from _q where label = %L)', num, name));
end $$;

do $$
begin
  -- Creating
  perform pg_temp.rec('blank number is assigned automatically', 'ok', pg_temp.quote('A', 1, 'auto', null));
  perform pg_temp.rec('automatic number is set', 'true', (pg_temp.num('auto') is not null and pg_temp.num('auto') like '%QT%')::text);
  perform pg_temp.rec('empty text is assigned automatically too', 'ok', pg_temp.quote('A', 1, 'auto2', '   '));
  perform pg_temp.rec('empty text gets a real number', 'true', (pg_temp.num('auto2') like '%QT%')::text);
  perform pg_temp.rec('a number from a Word quote is kept', 'ok', pg_temp.quote('A', 1, 'manual', 'GLE-412-NOV-2026'));
  perform pg_temp.rec('the typed number is stored', 'GLE-412-NOV-2026', pg_temp.num('manual'));
  perform pg_temp.rec('surrounding spaces are trimmed', 'ok', pg_temp.quote('A', 1, 'spaced', '  GLE-413-NOV-2026 '));
  perform pg_temp.rec('trimmed number is stored', 'GLE-413-NOV-2026', pg_temp.num('spaced'));
  perform pg_temp.rec('a number used by the company is refused', 'already used',
    substring(pg_temp.quote('A', 1, 'dup', 'GLE-412-NOV-2026') from 'already used'));
  perform pg_temp.rec('another company may use the same number', 'ok', pg_temp.quote('D', 2, 'other', 'GLE-412-NOV-2026'));
  perform pg_temp.rec('odd characters are refused', 'up to 40',
    substring(pg_temp.quote('A', 1, 'bad', '<b>GLE</b>') from 'up to 40'));
  perform pg_temp.rec('more than 40 characters are refused', 'up to 40',
    substring(pg_temp.quote('A', 1, 'long', repeat('A', 41)) from 'up to 40'));

  -- Editing
  perform pg_temp.rec('the number can be corrected', 'ok', pg_temp.renumber('A', 'manual', 'GLE-414-NOV-2026'));
  perform pg_temp.rec('corrected number is stored', 'GLE-414-NOV-2026', pg_temp.num('manual'));
  perform pg_temp.rec('a blank number on edit keeps the number', 'ok', pg_temp.renumber('A', 'manual', ''));
  perform pg_temp.rec('number kept after a blank edit', 'GLE-414-NOV-2026', pg_temp.num('manual'));
  perform pg_temp.rec('other edits keep the number', 'ok', pg_temp.try('A',
    'update public.quotations set client_name = ''Renamed client'' where id = (select id from _q where label = ''manual'')'));
  perform pg_temp.rec('number kept after another edit', 'GLE-414-NOV-2026', pg_temp.num('manual'));
  perform pg_temp.rec('renumbering onto a used number is refused', 'already used',
    substring(pg_temp.renumber('A', 'manual', 'GLE-413-NOV-2026') from 'already used'));
  perform pg_temp.rec('another company cannot renumber it', 'GLE-414-NOV-2026',
    (select pg_temp.renumber('D', 'manual', 'GLE-999-NOV-2026') || '') || pg_temp.num('manual'));
end $$;
-- That check concatenates 'ok' (no rows matched) with the number; keep only the number.
update _out set actual = regexp_replace(actual, '^ok', '') where check_name = 'another company cannot renumber it';

-- An invoiced quotation keeps its number (invoices refer to it by number).
insert into public.invoices (tenant_id, invoice_number, client_name, quotation_ref, gross_amount)
select 1, 'NUMBER-TEST-INV-1', 'Number test client', pg_temp.num('spaced'), 1050;
do $$
begin
  perform pg_temp.rec('an invoiced quotation cannot be renumbered', 'invoiced',
    substring(pg_temp.renumber('A', 'spaced', 'GLE-415-NOV-2026') from 'invoiced'));
  perform pg_temp.rec('invoiced number unchanged', 'GLE-413-NOV-2026', pg_temp.num('spaced'));
  perform pg_temp.rec('the checker is not callable by users', 'blocked', split_part(pg_temp.try('A',
    'select public.crm_check_quote_number(1, ''X-1'', null)'), ':', 1));
end $$;

-- One TAP line per recorded check.
select is(actual, expected, check_name) from _out order by n;

select * from finish();
ROLLBACK;
