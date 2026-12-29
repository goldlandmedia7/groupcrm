-- Work shifts (migration 20261229170000): who can clock, see and correct.
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _p(label text primary key, id bigint) on commit drop;
grant all on _ids, _p to authenticated;

-- E: employee managed by M. P: a colleague. A: administrator of company 1.
-- X: administrator of company 2. S: suspended employee.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['E','M','P','A','X','S'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'shift-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales s set status = case when i.label = 'S' then 'suspended' else 'active' end,
       disabled = (i.label = 'S'), administrator = false
  from _ids i where s.user_id = i.uid;
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'X' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null
         and r.role_key = case when i.label in ('A', 'X') then 'company_admin' else 'sales' end),
       'active', true, now() - interval '10 days'
from _ids i;
update public.tenant_memberships set manager_user_id = (select uid from _ids where label = 'M')
 where user_id = (select uid from _ids where label = 'E') and tenant_id = 1;
insert into public.projects (tenant_id, name, current_stage, status, progress_percent, contract_value, start_date, target_completion_date, created_by)
values (1, 'Shift test own', 'New Project', 'in_progress', 0, 0, current_date, current_date + 30, (select uid from _ids where label = 'E')),
       (2, 'Shift test other', 'New Project', 'in_progress', 0, 0, current_date, current_date + 30, (select uid from _ids where label = 'X'));
insert into _p select name, id from public.projects where name in ('Shift test own', 'Shift test other');

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.pid(lbl text) returns bigint language sql as $$ select id from _p where label = lbl $$;
-- The first column of sql run as lbl, or 'blocked: <message>'.
create or replace function pg_temp.run(lbl text, sql text) returns text language plpgsql as $$
declare outcome text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute sql into outcome;
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return outcome;
end $$;
create or replace function pg_temp.seen(lbl text) returns text language sql as $$
  select pg_temp.run(lbl, format('select count(*) from public.work_shifts where user_id = %L', pg_temp.uid('E'))) $$;
create or replace function pg_temp.sid() returns bigint language sql as $$
  select max(id) from public.work_shifts where user_id = pg_temp.uid('E') $$;
create or replace function pg_temp.fix(lbl text, from_h numeric, to_h numeric, reason text) returns text language sql as $$
  select pg_temp.run(lbl, format('select public.crm_correct_shift(%s, now() - %L::interval, now() - %L::interval, %L)',
    pg_temp.sid(), from_h || ' hours', to_h || ' hours', reason)) $$;

-- ---------- Clocking ----------
select alike(pg_temp.run('E', 'select public.crm_shift_clock_out()'), '%not clocked in%', 'clocking out needs a shift');
select alike(pg_temp.run('E', 'select public.crm_shift_clock_in(2)'), '%cannot clock in%', 'another company is refused');
select alike(pg_temp.run('E', format('select public.crm_shift_clock_in(1, %s)', pg_temp.pid('Shift test other'))), '%cannot log time%', 'a project of another company is refused');
select alike(pg_temp.run('P', format('select public.crm_shift_clock_in(1, %s)', pg_temp.pid('Shift test own'))), '%cannot log time%', 'a project the person cannot open is refused');
select alike(pg_temp.run('S', 'select public.crm_shift_clock_in(1)'), '%cannot clock in%', 'a suspended person cannot clock in');
select unalike(pg_temp.run('E', format('select public.crm_shift_clock_in(1, %s, ''Site visit'')', pg_temp.pid('Shift test own'))), 'blocked%', 'an employee clocks in on a project');
select alike(pg_temp.run('E', 'select public.crm_shift_clock_in(1)'), '%already clocked in%', 'a second open shift is refused');
select alike(pg_temp.run('E', format('insert into public.work_shifts (tenant_id, user_id, work_date) values (1, %L, current_date) returning id', pg_temp.uid('E'))), '%permission denied%', 'shifts cannot be written directly');
select alike(pg_temp.run('E', 'update public.work_shifts set started_at = now() - interval ''5 hours'' returning id'), '%permission denied%', 'times cannot be edited directly');
select alike(pg_temp.run('E', 'delete from public.work_shift_segments returning id'), '%permission denied%', 'periods cannot be deleted directly');
select unalike(coalesce(pg_temp.run('E', 'select public.crm_shift_switch(''break'')'), ''), 'blocked%', 'a break starts');
select unalike(coalesce(pg_temp.run('E', 'select public.crm_shift_switch(''work'')'), ''), 'blocked%', 'work resumes');
select unalike(coalesce(pg_temp.run('E', 'select public.crm_shift_clock_out()'), ''), 'blocked%', 'the employee clocks out');
select is((select count(*)::int from public.work_shift_segments where shift_id = pg_temp.sid() and ended_at is not null), 3, 'work, break and work are recorded');

-- ---------- Who sees it ----------
select is(pg_temp.seen('E'), '1', 'the employee sees their own shift');
select is(pg_temp.seen('M'), '1', 'their manager sees it');
select is(pg_temp.seen('A'), '1', 'the company administrator sees it');
select is(pg_temp.seen('P'), '0', 'a colleague does not see it');
select is(pg_temp.seen('X'), '0', 'another company does not see it');
select is(pg_temp.seen('S'), '0', 'a suspended person does not see it');
select is(pg_temp.run('P', format('select count(*) from public.work_shift_segments where shift_id = %s', pg_temp.sid())), '0', 'a colleague does not see its periods');

-- ---------- Totals: 2 h on the project, 30 min break, 3 h general ----------
update public.work_shifts set started_at = now() - interval '6 hours', ended_at = now() - interval '30 minutes',
       work_date = current_date where id = pg_temp.sid();
update public.work_shift_segments g set
  started_at = now() - case r.n when 1 then interval '6 hours' when 2 then interval '4 hours' else interval '3 hours 30 minutes' end,
  ended_at = now() - case r.n when 1 then interval '4 hours' when 2 then interval '3 hours 30 minutes' else interval '30 minutes' end
from (select id, row_number() over (order by id) n from public.work_shift_segments where shift_id = pg_temp.sid()) r where r.id = g.id;
create or replace function pg_temp.total(lbl text, what text, cond text) returns text language sql as $$
  select pg_temp.run(lbl, format('select %s from public.crm_shift_totals(1, current_date - 3, current_date + 1) where user_id = %L and %s', what, pg_temp.uid('E'), cond)) $$;
select is(pg_temp.total('M', 'work_seconds', 'is_total'), '18000', 'the manager sees 5 worked hours');
select is(pg_temp.total('M', 'break_seconds', 'is_total'), '1800', 'the break is counted apart');
select is(pg_temp.total('A', 'work_seconds', 'not is_total and project_name = ''Shift test own'''), '7200', '2 hours are on the project');
select is(pg_temp.total('P', 'count(*)', 'true'), '0', 'a colleague gets no totals');

-- ---------- Corrections ----------
select alike(pg_temp.fix('E', 7, 1, 'Forgot'), '%Ask your manager%', 'nobody corrects their own shift');
select alike(pg_temp.fix('P', 7, 1, 'Forgot'), '%cannot correct%', 'a colleague cannot correct it');
select alike(pg_temp.fix('X', 7, 1, 'Forgot'), '%cannot correct%', 'another company cannot correct it');
select alike(pg_temp.fix('M', 7, 1, ' '), '%why%', 'a reason is required');
select alike(pg_temp.fix('M', 7, -1, 'Forgot'), '%future%', 'a shift cannot end in the future');
select alike(pg_temp.fix('M', 1, 7, 'Forgot'), '%after the start%', 'the end must follow the start');
select unalike(coalesce(pg_temp.fix('M', 7, 1, 'Started earlier on site'), ''), 'blocked%', 'the manager corrects it');
select is(pg_temp.total('M', 'work_seconds', 'is_total'), '19800', 'the added hour counts and the cut half hour does not');
select is((select count(*)::int from public.user_access_audit_events where action = 'shift.corrected' and target_user_id = pg_temp.uid('E')
            and actor_user_id = pg_temp.uid('M') and details->>'reason' = 'Started earlier on site' and details ? 'before'), 1, 'the correction is audited with the old times');
select is((select count(*)::int from public.user_notifications where notification_type = 'shift_corrected' and user_id = pg_temp.uid('E')), 1, 'the employee is told');

-- ---------- Forgotten clock-out ----------
select unalike(pg_temp.run('E', 'select public.crm_shift_clock_in(1)'), 'blocked%', 'the employee clocks in again');
update public.work_shifts set started_at = now() - interval '30 hours', work_date = current_date - 1 where id = pg_temp.sid();
update public.work_shift_segments set started_at = now() - interval '30 hours' where shift_id = pg_temp.sid();
select is(pg_temp.total('M', 'work_seconds || ''/'' || needs_review', 'is_total'), '19800/1', 'a forgotten shift adds no hours and is flagged');
select alike(pg_temp.run('E', 'select public.crm_shift_switch(''break'')'), '%16 hours%', 'a forgotten shift cannot continue');
select unalike(pg_temp.run('E', 'select public.crm_shift_clock_in(1)'), 'blocked%', 'a new shift can start the next day');
select is((select count(*)::int from public.work_shifts where user_id = pg_temp.uid('E') and needs_review), 1, 'the forgotten shift waits for review');

select is(has_table_privilege('anon', 'public.work_shifts', 'SELECT')
  or has_function_privilege('anon', 'public.crm_shift_clock_in(bigint, bigint, text)', 'EXECUTE')
  or has_function_privilege('authenticated', 'public.crm_check_shift_project(bigint, bigint)', 'EXECUTE'), false, 'visitors have no access');

select * from finish();
ROLLBACK;
