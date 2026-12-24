-- Project reference numbers typed in or corrected by hand (migration
-- 20261224150000). Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _p(label text primary key, id bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _p, _out to authenticated;
grant usage on sequence _out_n_seq to authenticated;

-- A: company admin in company 1. X: company admin in company 2.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'ref-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false
 where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'X' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key = 'company_admin'),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.pid(lbl text) returns bigint language sql as $$ select id from _p where label = lbl $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
-- Runs sql as lbl: 'ok', or 'blocked: <message>'.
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
-- Rows an update changed as lbl ("0" means RLS hid the row).
create or replace function pg_temp.affected(lbl text, sql text) returns text language plpgsql as $$
declare n integer; outcome text;
begin
  perform pg_temp.act(lbl);
  begin
    execute sql;
    get diagnostics n = row_count;
    outcome := n::text;
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  perform pg_temp.done();
  return outcome;
end $$;
-- Creates a project as lbl with the given reference (null: none sent).
create or replace function pg_temp.project(lbl text, tenant int, name text, ref text)
returns text language plpgsql as $$
begin
  return pg_temp.try(lbl, format($q$
    with p as (
      insert into public.projects (tenant_id, name, reference_no, current_stage, status, progress_percent, contract_value, start_date, target_completion_date)
      values (%s, 'Reference test project', %L, 'New Project', 'in_progress', 0, 0, current_date, current_date + 30)
      returning id)
    insert into _p select %L, id from p$q$, tenant, ref, name));
end $$;
create or replace function pg_temp.ref(name text) returns text language sql as $$
  select p.reference_no from public.projects p join _p on _p.id = p.id where _p.label = name $$;
create or replace function pg_temp.rename(lbl text, name text, ref text) returns text language plpgsql as $$
begin
  return pg_temp.try(lbl, format(
    'update public.projects set reference_no = %L where id = (select id from _p where label = %L)', ref, name));
end $$;

do $$
begin
  -- ---------- Creating ----------
  perform pg_temp.rec('a typed reference is accepted', 'ok', pg_temp.project('A', 1, 'Typed', ' TEST-REF-901-DEC-2026 '));
  perform pg_temp.rec('a typed reference is kept, trimmed', 'TEST-REF-901-DEC-2026', pg_temp.ref('Typed'));
  perform pg_temp.rec('a blank reference is accepted', 'ok', pg_temp.project('A', 1, 'Auto', '  '));
  perform pg_temp.rec('a blank reference is numbered automatically', 'true',
    (pg_temp.ref('Auto') ~ '^GL-PRJ-[0-9]{4}-[0-9]{3,}$')::text);
  perform pg_temp.rec('no reference is numbered automatically', 'ok', pg_temp.project('A', 1, 'None', null));
  perform pg_temp.rec('the automatic number is set', 'true', (pg_temp.ref('None') like 'GL-PRJ-%')::text);
  perform pg_temp.rec('a reference used in the same company is refused', 'blocked: Project reference TEST-REF-901-DEC-2026 is already used by this company.',
    pg_temp.project('A', 1, 'Dup', 'TEST-REF-901-DEC-2026'));
  perform pg_temp.rec('another company may use the same reference', 'ok',
    pg_temp.project('X', 2, 'Other', 'TEST-REF-901-DEC-2026'));
  perform pg_temp.rec('a reference with markup is refused', 'blocked',
    split_part(pg_temp.project('A', 1, 'Bad', '<b>GLP</b>'), ':', 1));
  perform pg_temp.rec('a reference over 40 characters is refused', 'blocked',
    split_part(pg_temp.project('A', 1, 'Long', repeat('A', 41)), ':', 1));

  -- ---------- Correcting ----------
  perform pg_temp.rec('a reference can be corrected', 'ok', pg_temp.rename('A', 'Auto', 'TEST-REF-906-JAN-2026'));
  perform pg_temp.rec('the corrected reference is saved', 'TEST-REF-906-JAN-2026', pg_temp.ref('Auto'));
  perform pg_temp.rec('the correction is trimmed', 'ok', pg_temp.rename('A', 'Auto', '  TEST-REF-906-JAN-2026 '));
  perform pg_temp.rec('the trimmed correction is saved', 'TEST-REF-906-JAN-2026', pg_temp.ref('Auto'));
  perform pg_temp.rec('a blank correction keeps the reference', 'ok', pg_temp.rename('A', 'Auto', ''));
  perform pg_temp.rec('the reference is unchanged after a blank correction', 'TEST-REF-906-JAN-2026', pg_temp.ref('Auto'));
  perform pg_temp.rec('a null correction keeps the reference', 'ok', pg_temp.rename('A', 'Auto', null));
  perform pg_temp.rec('the reference is unchanged after a null correction', 'TEST-REF-906-JAN-2026', pg_temp.ref('Auto'));
  perform pg_temp.rec('a correction to a used reference is refused', 'blocked: Project reference TEST-REF-901-DEC-2026 is already used by this company.',
    pg_temp.rename('A', 'Auto', 'TEST-REF-901-DEC-2026'));
  perform pg_temp.rec('a correction with markup is refused', 'blocked',
    split_part(pg_temp.rename('A', 'Auto', '<script>'), ':', 1));
  perform pg_temp.rec('another company''s admin cannot change it', '0', pg_temp.affected('X', format(
    'update public.projects set reference_no = ''TEST-REF-999'' where id = %s', pg_temp.pid('Auto'))));
  perform pg_temp.rec('the reference is unchanged by another company', 'TEST-REF-906-JAN-2026', pg_temp.ref('Auto'));
  perform pg_temp.rec('a project still cannot move to another company', 'blocked',
    split_part(pg_temp.try('A', format('update public.projects set tenant_id = 2 where id = %s', pg_temp.pid('Auto'))), ':', 1));

  -- ---------- History and access ----------
  perform pg_temp.rec('the history records the new reference', 'TEST-REF-906-JAN-2026',
    (select details -> 'changes' -> 'reference_no' ->> 'to' from public.user_access_audit_events
      where action = 'project.updated' and (details ->> 'project_id')::bigint = pg_temp.pid('Auto')
        and details -> 'changes' ? 'reference_no'
      order by id limit 1));
  perform pg_temp.rec('the history names who changed it', 'true',
    (select (actor_user_id = pg_temp.uid('A'))::text from public.user_access_audit_events
      where action = 'project.updated' and (details ->> 'project_id')::bigint = pg_temp.pid('Auto')
        and details -> 'changes' ? 'reference_no'
      order by id limit 1));
  perform pg_temp.rec('users cannot call the reference check directly', 'false',
    has_function_privilege('authenticated', 'public.crm_check_project_reference(bigint,text,bigint)', 'execute')::text);
end $$;

-- One TAP line per recorded check.
select is(actual, expected, check_name) from _out order by n;

select * from finish();
ROLLBACK;
