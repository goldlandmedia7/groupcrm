-- Meeting outcomes (migration 20261219090000_meeting_outcomes): notes,
-- decisions and action items on a meeting; an action item becomes a task
-- only for someone who may edit the meeting and create the task. Throwaway
-- users, rolled back. pgTAP output; runs under `supabase test db`.
BEGIN;

select plan(19);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _vars to authenticated, anon;

-- A: Company Admin of Goldland (hosts the meeting), E: Sales in Goldland,
-- V: Viewer in Goldland, X: Sales in Abbadi Tech only.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','E','V','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'outcome-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Outcome'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.role_id(rkey text) returns bigint language sql as $$
  select id from public.access_roles where tenant_id is null and role_key = rkey $$;
create or replace function pg_temp.v(key text) returns bigint language sql as $$ select v from _vars where k = key $$;

insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
values (pg_temp.uid('A'), 1, pg_temp.role_id('company_admin'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('E'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('V'), 1, pg_temp.role_id('viewer'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('X'), 2, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day');

with m as (
  insert into public.meetings (tenant_id, title, host_id, room_name, join_code)
  values (1, 'Site handover review', pg_temp.uid('A'),
          'outcome-test-' || gen_random_uuid(), upper(substr(md5(random()::text), 1, 8)))
  returning id
) insert into _vars select 'meeting', id from m;

create or replace function pg_temp.as_user(lbl text, sql text) returns text language plpgsql as $$
declare r text;
begin
  if lbl = 'anon' then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
  begin
    execute sql;
    r := 'ok';
  exception when others then
    r := 'blocked: ' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create or replace function pg_temp.count_as(lbl text, sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  if lbl = 'anon' then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
  begin
    execute 'select count(*) from (' || sql || ') q' into n;
  exception when others then
    n := -1;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return n;
end $$;

create or replace function pg_temp.add(lbl text, kind text, body text) returns text language sql as $$
  select pg_temp.as_user(lbl, format(
    'insert into public.meeting_outcomes (meeting_id, kind, decision, created_by) values (%s, %L, %L, %L)',
    pg_temp.v('meeting'), kind, body, pg_temp.uid('X'))) $$;
create or replace function pg_temp.make_task(lbl text, outcome bigint, assignee text) returns text language sql as $$
  select pg_temp.as_user(lbl, format(
    'select public.crm_create_task_from_meeting_outcome(%s, %L::uuid, now() + interval ''2 days'')',
    outcome, pg_temp.uid(assignee))) $$;
create or replace function pg_temp.outcomes(lbl text) returns bigint language sql as $$
  select pg_temp.count_as(lbl, format('select 1 from public.meeting_outcomes where meeting_id = %s', pg_temp.v('meeting'))) $$;

-- ===================== RECORDING OUTCOMES =====================
select is(pg_temp.add('A', 'action', 'Send the snag list to the client'), 'ok', 'the host can record an action item');
select is(pg_temp.add('E', 'decision', 'Handover moves to Thursday'), 'ok', 'a colleague who can edit meetings can record a decision');
select is(pg_temp.add('E', 'action', 'Book the final inspection'), 'ok', 'a colleague can record a second action item');
insert into _vars select 'action1', id from public.meeting_outcomes where meeting_id = pg_temp.v('meeting') and decision like 'Send the snag%';
insert into _vars select 'decision', id from public.meeting_outcomes where meeting_id = pg_temp.v('meeting') and kind = 'decision';
insert into _vars select 'action2', id from public.meeting_outcomes where meeting_id = pg_temp.v('meeting') and decision like 'Book%';
select is((select created_by from public.meeting_outcomes where id = pg_temp.v('action1')), pg_temp.uid('A'),
  'the author is taken from the session, not from the request');
select alike(pg_temp.add('V', 'note', 'Viewer note'), 'blocked: %row-level security%', 'a viewer cannot record outcomes');
select alike(pg_temp.add('E', 'gossip', 'Wrong kind'), 'blocked: %meeting_outcomes_kind_check%', 'unknown outcome kinds are refused');
select alike(pg_temp.as_user('A', format('insert into public.meeting_outcomes (meeting_id, kind, decision, task_id) values (%s, ''action'', ''Pre-linked'', 1)', pg_temp.v('meeting'))),
  'blocked: Create the task from the action item instead', 'an outcome cannot be created already linked to a task');

-- ===================== READING =====================
select is(pg_temp.outcomes('V'), 3::bigint, 'a viewer who can see the meeting sees its outcomes');
select is(pg_temp.outcomes('X'), 0::bigint, 'someone from another company sees no outcomes');
select is(pg_temp.outcomes('anon'), -1::bigint, 'anonymous visitors cannot read outcomes');

-- ===================== ACTION ITEM TO TASK =====================
select is(pg_temp.make_task('A', pg_temp.v('action1'), 'E'), 'ok', 'the host turns an action item into a task');
insert into _vars select 'task', task_id from public.meeting_outcomes where id = pg_temp.v('action1');
select ok((select tenant_id = 1 and assignee_user_id = pg_temp.uid('E') and assigned_by = pg_temp.uid('A')
             and text = 'Send the snag list to the client' and status = 'todo' and due_date > now()
           from public.tasks where id = pg_temp.v('task')),
  'the task is in the meeting''s company, assigned by the host to the chosen person, with the due date');
select is(pg_temp.count_as('E', format('select 1 from public.tasks where id = %s', pg_temp.v('task'))), 1::bigint,
  'the assignee sees the new task');
select alike(pg_temp.make_task('A', pg_temp.v('action1'), 'E'), 'blocked: A task already exists%', 'an action item becomes a task only once');
select alike(pg_temp.make_task('A', pg_temp.v('decision'), 'E'), 'blocked: Only action items%', 'decisions do not become tasks');
select alike(pg_temp.make_task('V', pg_temp.v('action2'), 'E'), 'blocked: You cannot create a task from this outcome', 'a viewer cannot create tasks from outcomes');
select alike(pg_temp.make_task('A', pg_temp.v('action2'), 'X'), 'blocked: You cannot assign a task to this person', 'the task cannot go to someone outside the company');

-- ===================== LINKS CANNOT BE FORGED =====================
select alike(pg_temp.as_user('E', format('update public.meeting_outcomes set task_id = %s where id = %s', pg_temp.v('task'), pg_temp.v('action2'))),
  'ok', 'an editor can link an action item to an existing task they can see in the same company');
select alike(pg_temp.as_user('E', format('update public.meeting_outcomes set task_id = null where id = %s', pg_temp.v('action1'))),
  'blocked: This action item cannot be linked%', 'an existing task link cannot be removed or swapped');

select * from finish();
ROLLBACK;
