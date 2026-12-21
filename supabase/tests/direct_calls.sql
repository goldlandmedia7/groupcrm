-- Direct calls (migration 20261219210000_direct_calls): ringing one colleague,
-- answering, declining, missed calls, and who may call whom. Throwaway users,
-- rolled back. pgTAP output; runs under `supabase test db`.
BEGIN;

select plan(30);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _vars to authenticated, anon;

-- A, B: Sales in Goldland; V: Viewer in Goldland; D: Sales in Goldland,
-- suspended; X: Sales in Abbadi Tech; S: Super Admin (member of Goldland).
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','B','V','D','X','S'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'call-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Caller'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.role_id(rkey text) returns bigint language sql as $$
  select id from public.access_roles where tenant_id is null and role_key = rkey $$;
create or replace function pg_temp.v(key text) returns bigint language sql as $$ select v from _vars where k = key $$;
create or replace function pg_temp.keep(key text, val text) returns text language plpgsql as $$
begin
  if val ~ '^[0-9]+$' then
    insert into _vars values (key, val::bigint) on conflict (k) do update set v = excluded.v;
  end if;
  return val;
end $$;

insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
values (pg_temp.uid('A'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('B'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('V'), 1, pg_temp.role_id('viewer'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('D'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('X'), 2, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'),
       (pg_temp.uid('S'), 1, pg_temp.role_id('super_admin'), 'active', true, now() - interval '1 day');
update public.sales set disabled = true where user_id = pg_temp.uid('D');

-- Runs `sql` as the user; returns the first column of the first row as text,
-- 'ok' when there is none, or the error.
create or replace function pg_temp.run_as(lbl text, sql text) returns text language plpgsql as $$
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
    execute sql into r;
    r := coalesce(r, 'ok');
  exception when others then
    r := 'blocked: ' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create or replace function pg_temp.call(lbl text, callee text, mode text default 'video') returns text language sql as $$
  select pg_temp.run_as(lbl, format('select public.crm_start_direct_call(%L, %L)', pg_temp.uid(callee), mode)) $$;
create or replace function pg_temp.answer(lbl text, call_key text, accept boolean) returns text language sql as $$
  select pg_temp.run_as(lbl, format('select public.crm_answer_direct_call(%s, %L)', pg_temp.v(call_key), accept)) $$;
create or replace function pg_temp.hang_up(lbl text, call_key text) returns text language sql as $$
  select pg_temp.run_as(lbl, format('select public.crm_end_direct_call(%s)', pg_temp.v(call_key))) $$;
create or replace function pg_temp.status(call_key text) returns text language sql as $$
  select status from public.direct_calls where id = pg_temp.v(call_key) $$;
create or replace function pg_temp.notified(lbl text, kind text, call_key text) returns boolean language sql as $$
  select exists (select 1 from public.user_notifications
                 where user_id = pg_temp.uid(lbl) and notification_type = kind
                   and (payload ->> 'call_id')::bigint = pg_temp.v(call_key)) $$;

-- ===================== WHO CAN BE CALLED =====================
select is(pg_temp.run_as('A', 'select string_agg(first_name, '','' order by first_name) from public.crm_callable_people() where last_name = ''Caller'''),
  'B,S,V', 'a salesperson can ring colleagues in their company (not other companies, not suspended people)');
select is(pg_temp.run_as('V', 'select count(*) from public.crm_callable_people()'), '0', 'a viewer cannot ring anyone');

-- ===================== RINGING AND ANSWERING =====================
select ok(pg_temp.keep('ab', pg_temp.call('A', 'B')) ~ '^[0-9]+$', 'a salesperson can call a colleague');
select is(pg_temp.status('ab'), 'ringing', 'the call is ringing');
select ok(pg_temp.notified('B', 'call_incoming', 'ab'), 'the person called gets an incoming-call notification');
select is(pg_temp.run_as('B', format('select mode from public.direct_calls where id = %s', pg_temp.v('ab'))), 'video', 'the person called can see the call');
select is(pg_temp.run_as('X', 'select count(*) from public.direct_calls') || '|' || pg_temp.run_as('V', 'select count(*) from public.direct_calls'),
  '0|0', 'nobody else can see the call');
select is(pg_temp.call('A', 'V'), 'blocked: You already have a call ringing', 'one ringing call at a time');
select is(pg_temp.call('S', 'B'), 'blocked: This person is on another call', 'a busy person cannot be called');
select is(pg_temp.answer('V', 'ab', true), 'blocked: This call is not for you', 'only the person called can answer');
select is(pg_temp.answer('B', 'ab', true), 'accepted', 'the person called can accept');
select is((select invite_status from public.meeting_participants mp join public.direct_calls d on d.meeting_id = mp.meeting_id
           where d.id = pg_temp.v('ab') and mp.user_id = pg_temp.uid('B')), 'admitted',
  'accepting lets them into the call room');
select is((select row(m.kind, m.status, m.guest_access, m.host_id = pg_temp.uid('A'))::text from public.meetings m
           join public.direct_calls d on d.meeting_id = m.id where d.id = pg_temp.v('ab')),
  row('call', 'live', 'closed', true)::text, 'the call room is a live call, closed to guests, hosted by the caller');
select is(pg_temp.hang_up('A', 'ab'), 'ended', 'either person can hang up');
select is((select m.status from public.meetings m join public.direct_calls d on d.meeting_id = m.id where d.id = pg_temp.v('ab')),
  'ended', 'hanging up closes the call room');

-- ===================== DECLINED, CANCELLED, MISSED =====================
select ok(pg_temp.keep('sx', pg_temp.call('S', 'X', 'audio')) ~ '^[0-9]+$', 'a super admin can call someone in another company');
select is(pg_temp.answer('X', 'sx', false), 'declined', 'the person called can decline');
select is(pg_temp.answer('X', 'sx', true), 'declined', 'a declined call cannot be accepted');
select ok(pg_temp.keep('av', pg_temp.call('A', 'V')) ~ '^[0-9]+$', 'a viewer can receive a call');
select is(pg_temp.hang_up('A', 'av'), 'cancelled', 'the caller can stop ringing');
select ok(pg_temp.notified('V', 'call_missed', 'av'), 'a stopped call shows as missed to the person called');
select ok(pg_temp.keep('ab2', pg_temp.call('A', 'B', 'audio')) ~ '^[0-9]+$', 'a new call can start after the last one ended');
update public.direct_calls set created_at = now() - interval '1 minute' where id = pg_temp.v('ab2');
select is(pg_temp.answer('B', 'ab2', true), 'missed', 'a call not answered in 45 seconds cannot be accepted');
select ok(pg_temp.status('ab2') = 'missed' and pg_temp.notified('B', 'call_missed', 'ab2'), 'it is recorded as missed and the person is told');

-- ===================== REFUSED =====================
select is(pg_temp.call('A', 'X') || '|' || pg_temp.call('V', 'A') || '|' || pg_temp.call('A', 'D'),
  'blocked: You cannot call this person|blocked: You cannot call this person|blocked: You cannot call this person',
  'no calls to another company, from a viewer, or to a suspended person');
select is(pg_temp.call('A', 'A'), 'blocked: You cannot call yourself', 'nobody can call themselves');
insert into public.user_permission_overrides (user_id, tenant_id, permission_key, effect, data_scope, reason, granted_by)
values (pg_temp.uid('B'), 1, 'calls.create', 'deny', 'tenant', 'Calls test', pg_temp.uid('S'));
select is(pg_temp.call('B', 'A'), 'blocked: You cannot call this person', 'an admin can take calling away from one person');
insert into public.direct_calls (tenant_id, caller_id, callee_id, mode, status, created_at)
select 1, pg_temp.uid('A'), pg_temp.uid('B'), 'audio', 'ended', now() - interval '1 minute' from generate_series(1, 10);
select is(pg_temp.call('A', 'B'), 'blocked: Too many calls in a short time. Try again in a few minutes.', 'calls are rate limited');
select alike(pg_temp.run_as('anon', format('select public.crm_start_direct_call(%L, ''audio'')', pg_temp.uid('B'))), 'blocked: permission denied%',
  'anonymous visitors cannot call');
select alike(pg_temp.run_as('A', format('insert into public.direct_calls (tenant_id, caller_id, callee_id, mode) values (1, %L, %L, ''audio'')', pg_temp.uid('A'), pg_temp.uid('B'))),
  'blocked: permission denied%', 'calls cannot be written directly');

select * from finish();
ROLLBACK;
