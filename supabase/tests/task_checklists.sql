-- Task checklists (migration 20261218190000_task_checklists): visible to
-- whoever can see the task, changed only through the checklist functions by
-- whoever may edit the task, every change in the task history. Throwaway
-- users, rolled back. pgTAP output; runs under `supabase test db`.
BEGIN;

select plan(22);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _vars to authenticated, anon;

-- A: Company Admin of Goldland (assigns the task), E: Sales in Goldland
-- (the assignee), V: Viewer in Goldland, X: Sales in Abbadi Tech only.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','E','V','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'checklist-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Checklist'), false, now(), now(), now());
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

-- An open Goldland task assigned by A to E, and a finished one.
with t as (
  insert into public.tasks (tenant_id, text, type, status, assignee_user_id, assigned_by)
  values (1, 'Checklist test task', 'None', 'todo', pg_temp.uid('E'), pg_temp.uid('A')) returning id
) insert into _vars select 'task', id from t;
with t as (
  insert into public.tasks (tenant_id, text, type, status, assignee_user_id, assigned_by)
  values (1, 'Checklist finished task', 'None', 'todo', pg_temp.uid('E'), pg_temp.uid('A')) returning id
) insert into _vars select 'done_task', id from t;

-- Runs `sql` as the given user (or anon) and reports 'ok' or the error.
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

-- Counts rows of `sql` as the given user; -1 when the read is refused.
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

create or replace function pg_temp.add(lbl text, task bigint, title text) returns text language sql as $$
  select pg_temp.as_user(lbl, format('select public.crm_add_task_checklist_item(%s, %L)', task, title)) $$;
create or replace function pg_temp.tick(lbl text, item bigint, done boolean) returns text language sql as $$
  select pg_temp.as_user(lbl, format('select public.crm_set_task_checklist_item_done(%s, %L)', item, done)) $$;
create or replace function pg_temp.items(lbl text) returns bigint language sql as $$
  select pg_temp.count_as(lbl, format('select 1 from public.task_checklist_items where task_id = %s', pg_temp.v('task'))) $$;

-- ===================== ADDING =====================
select is(pg_temp.add('E', pg_temp.v('task'), '  Measure the site  '), 'ok', 'the assignee can add a step');
select is(pg_temp.add('A', pg_temp.v('task'), 'Send the drawings'), 'ok', 'the person who assigned the task can add a step');
insert into _vars select 'item1', id from public.task_checklist_items where task_id = pg_temp.v('task') and position = 0;
insert into _vars select 'item2', id from public.task_checklist_items where task_id = pg_temp.v('task') and position = 1;
select is((select title from public.task_checklist_items where id = pg_temp.v('item1')), 'Measure the site', 'step titles are trimmed');
select alike(pg_temp.add('V', pg_temp.v('task'), 'Viewer step'), 'blocked: You cannot change this task''s checklist', 'a viewer cannot add a step');
select alike(pg_temp.add('X', pg_temp.v('task'), 'Other company step'), 'blocked: You cannot change this task''s checklist', 'someone from another company cannot add a step');
select alike(pg_temp.add('E', pg_temp.v('task'), '   '), 'blocked: Write a checklist step%', 'an empty step is refused');
select alike(pg_temp.add('anon', pg_temp.v('task'), 'Anon step'), 'blocked: permission denied%', 'anonymous visitors cannot call the functions');

-- ===================== READING =====================
select is(pg_temp.items('V'), 2::bigint, 'a viewer who can see the task sees its checklist');
select is(pg_temp.items('X'), 0::bigint, 'someone from another company sees no checklist');
select is(pg_temp.items('anon'), -1::bigint, 'anonymous visitors cannot read checklists');

-- ===================== TICKING =====================
select is(pg_temp.tick('E', pg_temp.v('item1'), true), 'ok', 'the assignee can tick a step');
select ok((select is_done and done_by = pg_temp.uid('E') and done_at is not null from public.task_checklist_items where id = pg_temp.v('item1')),
  'a ticked step records who ticked it and when');
select is(pg_temp.count_as('V', format('select 1 from public.task_checklist_progress where task_id = %s and total = 2 and done = 1', pg_temp.v('task'))),
  1::bigint, 'progress shows 1 of 2 to a viewer');
select alike(pg_temp.tick('V', pg_temp.v('item2'), true), 'blocked: You cannot change this task''s checklist', 'a viewer cannot tick a step');
select is(pg_temp.tick('E', pg_temp.v('item1'), false), 'ok', 'the assignee can untick a step');
select ok((select not is_done and done_by is null and done_at is null from public.task_checklist_items where id = pg_temp.v('item1')),
  'an unticked step clears who ticked it');

-- ===================== NO DIRECT WRITES =====================
select alike(pg_temp.as_user('E', format('insert into public.task_checklist_items (tenant_id, task_id, title) values (1, %s, %L)', pg_temp.v('task'), 'Direct')),
  'blocked: permission denied%', 'nobody can insert steps directly');
select alike(pg_temp.as_user('A', format('update public.task_checklist_items set is_done = true, done_at = now() where id = %s', pg_temp.v('item2'))),
  'blocked: permission denied%', 'nobody can update steps directly');

-- ===================== FINISHED TASKS, REMOVAL, HISTORY =====================
select is(pg_temp.add('E', pg_temp.v('done_task'), 'Before finishing'), 'ok', 'a step can be added before the task is finished');
update public.tasks set status = 'done' where id = pg_temp.v('done_task');
select alike(pg_temp.add('E', pg_temp.v('done_task'), 'After finishing'), 'blocked: Reopen the task%', 'a finished task''s checklist is locked');

select is(pg_temp.as_user('A', format('select public.crm_delete_task_checklist_item(%s)', pg_temp.v('item2'))), 'ok', 'the person who assigned the task can remove a step');
select is((select array_agg(kind order by id) from public.task_activity where task_id = pg_temp.v('task') and kind like 'checklist%'),
  array['checklist_added','checklist_added','checklist_done','checklist_reopened','checklist_removed'],
  'every checklist change is in the task history');

select * from finish();
ROLLBACK;
