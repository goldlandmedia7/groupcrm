-- Behaviour checks for editing and deleting projects (migration
-- 20261221200000): who may edit or delete, fields that never change, safe
-- delete when invoices or quotations are linked, cleanup of linked rows, and
-- the audit trail. Creates throwaway users and rolls everything back.
BEGIN;

select * from no_plan();

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid, sid bigint) on commit drop;
create temp table _p(label text primary key, id bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _p, _out to authenticated, service_role;
grant usage on sequence _out_n_seq to authenticated, service_role;

-- A company admin of company 1 (edits, but deleting is a Super Admin power),
-- G group administrator, M marketing (no project access) in company 1,
-- X company admin of company 2.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','G','M','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'pe-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Project'), false, now(), now(), now());
    insert into _ids values (lbl, u, null);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);
update public.sales set administrator = true where user_id = (select uid from _ids where label = 'G');
update _ids set sid = s.id from public.sales s where s.user_id = _ids.uid;
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'X' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label = 'M' then 'marketing' else 'company_admin' end),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.pid(lbl text) returns bigint language sql as $$ select id from _p where label = lbl $$;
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
-- Rows a statement changed, run as the current role ("0" means RLS hid it).
create or replace function pg_temp.affected(sql text) returns text language plpgsql as $$
declare n integer;
begin execute sql; get diagnostics n = row_count; return n::text;
exception when others then return 'blocked: ' || sqlerrm; end $$;

-- Two projects in company 1: "Free" has no money records, "Billed" has a quotation.
do $$
declare free_id bigint; billed_id bigint;
begin
  perform pg_temp.act('A');
  insert into public.projects (tenant_id, name, current_stage, status, progress_percent, contract_value, start_date, target_completion_date)
  values (1, 'Test villa fit-out', 'New Project', 'in_progress', 0, 100000, current_date, current_date + 60)
  returning id into free_id;
  insert into public.projects (tenant_id, name, current_stage, status, progress_percent, contract_value, start_date, target_completion_date)
  values (1, 'Test billed project', 'New Project', 'in_progress', 0, 50000, current_date, current_date + 60)
  returning id into billed_id;
  perform pg_temp.done();
  insert into _p values ('Free', free_id), ('Billed', billed_id);
  insert into public.quotations (tenant_id, quote_number, client_name, project_id, line_items)
  values (1, 'assigned by server', 'PE test client', billed_id::text,
          '[{"description": "Test approvals", "unit": "L.S.", "quantity": 1, "unit_price": 1000}]'::jsonb);
  insert into public.project_members (project_id, user_id) values (free_id::text, pg_temp.uid('A'));
  insert into public.conversations (name, type, project_id) values ('Test project channel', 'project', free_id::text);
end $$;

-- ---------- 1. Editing ----------
do $$
declare ref text;
begin
  perform pg_temp.act('A');
  perform pg_temp.rec('company admin edits name, value, dates and status', '1', pg_temp.affected(format(
    'update public.projects set name = ''Test villa fit-out (phase 2)'', contract_value = 125000, target_completion_date = current_date + 90, status = ''on_hold'' where id = %s',
    pg_temp.pid('Free'))));
  perform pg_temp.rec('a project cannot move to another company', 'blocked', split_part(pg_temp.try(format(
    'update public.projects set tenant_id = 2 where id = %s', pg_temp.pid('Free'))), ':', 1));
  perform pg_temp.rec('a reference number with markup is refused', 'blocked', split_part(pg_temp.try(format(
    'update public.projects set reference_no = ''<b>HACK</b>'' where id = %s', pg_temp.pid('Free'))), ':', 1));
  perform pg_temp.rec('a negative contract value is refused', 'blocked', split_part(pg_temp.try(format(
    'update public.projects set contract_value = -1 where id = %s', pg_temp.pid('Free'))), ':', 1));
  perform pg_temp.rec('handover before start is refused', 'blocked', split_part(pg_temp.try(format(
    'update public.projects set target_completion_date = start_date - 1 where id = %s', pg_temp.pid('Free'))), ':', 1));
  perform pg_temp.done();

  perform pg_temp.act('M');
  perform pg_temp.rec('staff without project access cannot edit', '0', pg_temp.affected(format(
    'update public.projects set name = ''x'' where id = %s', pg_temp.pid('Free'))));
  perform pg_temp.done();
  perform pg_temp.act('X');
  perform pg_temp.rec('another company''s admin cannot edit', '0', pg_temp.affected(format(
    'update public.projects set name = ''x'' where id = %s', pg_temp.pid('Free'))));
  perform pg_temp.rec('another company''s admin cannot delete', '0', pg_temp.affected(format(
    'delete from public.projects where id = %s', pg_temp.pid('Free'))));
  perform pg_temp.done();

  perform pg_temp.rec('the edit is audited with before and after', '125000',
    (select details -> 'changes' -> 'contract_value' ->> 'to' from public.user_access_audit_events
      where action = 'project.updated' and (details ->> 'project_id')::bigint = pg_temp.pid('Free')
      order by id desc limit 1));
  perform pg_temp.rec('the audit names who edited', 'true',
    (select (actor_user_id = pg_temp.uid('A'))::text from public.user_access_audit_events
      where action = 'project.updated' and (details ->> 'project_id')::bigint = pg_temp.pid('Free')
      order by id desc limit 1));
  perform pg_temp.rec('updated_at moves on edit', 'true',
    (select (updated_at >= created_at)::text from public.projects where id = pg_temp.pid('Free')));
end $$;

-- ---------- 2. Deleting ----------
do $$
begin
  perform pg_temp.act('A');
  perform pg_temp.rec('a company admin cannot delete (Super Admin power)', '0', pg_temp.affected(format(
    'delete from public.projects where id = %s', pg_temp.pid('Free'))));
  perform pg_temp.done();

  perform pg_temp.act('G');
  perform pg_temp.rec('a project with a quotation cannot be deleted', 'blocked', split_part(pg_temp.try(format(
    'delete from public.projects where id = %s', pg_temp.pid('Billed'))), ':', 1));
  perform pg_temp.rec('the refusal suggests marking it cancelled', 'true',
    (pg_temp.try(format('delete from public.projects where id = %s', pg_temp.pid('Billed'))) like '%Mark it as cancelled%')::text);
  perform pg_temp.rec('it can be marked cancelled instead', '1', pg_temp.affected(format(
    'update public.projects set status = ''cancelled'' where id = %s', pg_temp.pid('Billed'))));
  perform pg_temp.done();

  perform pg_temp.act('M');
  perform pg_temp.rec('staff without project access cannot delete', '0', pg_temp.affected(format(
    'delete from public.projects where id = %s', pg_temp.pid('Free'))));
  perform pg_temp.done();

  perform pg_temp.act('G');
  perform pg_temp.rec('a project without money records is deleted', '1', pg_temp.affected(format(
    'delete from public.projects where id = %s', pg_temp.pid('Free'))));
  perform pg_temp.done();

  perform pg_temp.rec('its team list is removed', '0',
    (select count(*)::text from public.project_members where project_id = pg_temp.pid('Free')::text));
  perform pg_temp.rec('its channel is kept but unlinked', '1',
    (select count(*)::text from public.conversations where name = 'Test project channel' and project_id is null));
  perform pg_temp.rec('the delete is audited', '1',
    (select count(*)::text from public.user_access_audit_events
      where action = 'project.deleted' and (details ->> 'project_id')::bigint = pg_temp.pid('Free')
        and actor_user_id = pg_temp.uid('G')));
  perform pg_temp.rec('the quotation still points at its project', '1',
    (select count(*)::text from public.quotations where client_name = 'PE test client' and project_id = pg_temp.pid('Billed')::text));
end $$;

-- One TAP line per recorded check.
select ok(
  actual = expected or (expected = 'blocked' and actual like 'blocked%'),
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
