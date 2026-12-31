-- Behaviour checks for meeting, project and payment alerts and the test alert
-- (migration 20261231120000). Creates throwaway users, rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _r(label text primary key, id bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _r, _out to authenticated, anon;
grant usage on sequence _out_n_seq to authenticated, anon;

-- A and C company admins, E sales (cannot see invoices), all of company 1.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','C','E'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'ma-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Alerts'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, 1,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case i.label when 'E' then 'sales' else 'company_admin' end),
       'active', true, now() - interval '2 days'
from _ids i;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.rid(lbl text) returns bigint language sql as $$ select id from _r where label = lbl $$;
create or replace function pg_temp.sale(lbl text) returns bigint language sql as $$
  select id from public.sales where user_id = pg_temp.uid(lbl) $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select uid from _ids where label = lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
create or replace function pg_temp.try(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok';
exception when others then return 'blocked: ' || sqlerrm; end $$;
create or replace function pg_temp.alerts(lbl text, kind text) returns text language sql as $$
  select count(*)::text from public.user_notifications
   where user_id = pg_temp.uid(lbl) and notification_type = kind $$;

-- ---------- 1. Meeting invitations ----------
do $$
declare m bigint; c bigint; x bigint;
begin
  insert into public.meetings (tenant_id, title, kind, host_id, scheduled_start, scheduled_end, timezone, status, room_name, join_code)
  values (1, 'Site review', 'scheduled', pg_temp.uid('A'), now() + interval '1 day', now() + interval '25 hours', 'Asia/Dubai', 'scheduled', 'MA-ROOM-1', 'MA-1111')
  returning id into m;
  insert into public.meetings (tenant_id, title, kind, host_id, scheduled_start, scheduled_end, timezone, status, room_name, join_code)
  values (1, 'A call', 'call', pg_temp.uid('A'), now(), now() + interval '1 hour', 'Asia/Dubai', 'live', 'MA-ROOM-2', 'MA-2222')
  returning id into c;
  insert into public.meetings (tenant_id, title, kind, host_id, scheduled_start, scheduled_end, timezone, status, room_name, join_code)
  values (1, 'Over', 'scheduled', pg_temp.uid('A'), now() - interval '2 days', now() - interval '47 hours', 'Asia/Dubai', 'ended', 'MA-ROOM-3', 'MA-3333')
  returning id into x;
  insert into public.meeting_participants (meeting_id, user_id, role, invite_status)
  values (m, pg_temp.uid('C'), 'attendee', 'invited'), (m, pg_temp.uid('A'), 'attendee', 'invited'),
         (c, pg_temp.uid('C'), 'attendee', 'invited'), (x, pg_temp.uid('C'), 'attendee', 'invited');
end $$;
select pg_temp.rec('an invited person is told once; calls and ended meetings are not invitations', '1', pg_temp.alerts('C', 'meeting_invite'));
select pg_temp.rec('the host is not told about their own meeting', '0', pg_temp.alerts('A', 'meeting_invite'));

-- ---------- 2. Projects ----------
select pg_temp.act('A');
select pg_temp.rec('a project is created with an engineer', 'ok', pg_temp.try(format(
  'with p as (insert into public.projects (tenant_id, name, contract_value, engineer_id) values (1, %L, 1000, %s) returning id)
   insert into _r select %L, id from p', 'Alert villa', pg_temp.sale('C'), 'P')));
select pg_temp.rec('an unrelated edit is saved', 'ok', pg_temp.try(format(
  'update public.projects set name = %L where id = %s', 'Alert villa 2', pg_temp.rid('P'))));
select pg_temp.done();
select pg_temp.rec('the engineer is told once', '1', pg_temp.alerts('C', 'project_assigned'));
select pg_temp.act('A');
select pg_temp.rec('taking the project over yourself is saved', 'ok', pg_temp.try(format(
  'update public.projects set engineer_id = %s where id = %s', pg_temp.sale('A'), pg_temp.rid('P'))));
select pg_temp.done();
select pg_temp.rec('taking it yourself raises nothing', '0', pg_temp.alerts('A', 'project_assigned'));
-- No signed-in person, as in a handover.
update public.projects set engineer_id = pg_temp.sale('C') where id = pg_temp.rid('P');
select pg_temp.rec('a system change raises nothing', '1', pg_temp.alerts('C', 'project_assigned'));
-- As the table owner, but on behalf of A.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('A'), 'role', 'authenticated')::text, true);
insert into public.project_members (project_id, user_id) values (pg_temp.rid('P')::text, pg_temp.uid('E'));
select pg_temp.done();
select pg_temp.rec('a new team member is told', '1', pg_temp.alerts('E', 'project_assigned'));

-- ---------- 3. Payments ----------
do $$
declare i bigint; j bigint;
begin
  insert into public.invoices (tenant_id, client_name, gross_amount, due_date, created_by)
  values (1, 'Alert client', 1000, current_date + 30, pg_temp.uid('C')) returning id into i;
  insert into public.invoices (tenant_id, client_name, gross_amount, due_date, created_by)
  values (1, 'Alert client', 1000, current_date + 30, pg_temp.uid('E')) returning id into j;
  insert into _r values ('I', i), ('J', j);
end $$;
select pg_temp.act('C');
select pg_temp.rec('the creator records a payment', 'ok', pg_temp.try(format(
  'select public.crm_record_invoice_payment(%s, 100, %L, %L, current_date)', pg_temp.rid('I'), 'cash', 'MA-1')));
select pg_temp.done();
select pg_temp.rec('their own payment raises nothing', '0', pg_temp.alerts('C', 'payment_recorded'));
select pg_temp.act('A');
select pg_temp.rec('a colleague records a payment', 'ok', pg_temp.try(format(
  'select public.crm_record_invoice_payment(%s, 200, %L, %L, current_date)', pg_temp.rid('I'), 'cash', 'MA-2')));
select pg_temp.rec('and one on the other invoice', 'ok', pg_temp.try(format(
  'select public.crm_record_invoice_payment(%s, 100, %L, %L, current_date)', pg_temp.rid('J'), 'cash', 'MA-3')));
select pg_temp.done();
select pg_temp.rec('the creator is told', '1', pg_temp.alerts('C', 'payment_recorded'));
select pg_temp.rec('with the amount', 'Payment recorded: AED 200.00', (
  select title from public.user_notifications where user_id = pg_temp.uid('C') and notification_type = 'payment_recorded'));
select pg_temp.rec('a creator who may not see invoices is not told', '0', pg_temp.alerts('E', 'payment_recorded'));

-- ---------- 4. Test alert ----------
select pg_temp.act('E');
select pg_temp.rec('a person sends themselves a test alert', 'ok', pg_temp.try('select public.crm_send_test_alert()'));
select pg_temp.rec('not twice in a row', 'blocked', pg_temp.try('select public.crm_send_test_alert()'));
select pg_temp.done();
select pg_temp.rec('it reaches them', '1', pg_temp.alerts('E', 'test_alert'));
select pg_temp.rec('and nobody else', '0', pg_temp.alerts('A', 'test_alert'));
select pg_temp.anon();
select pg_temp.rec('signed-out visitors cannot send one', 'blocked', pg_temp.try('select public.crm_send_test_alert()'));
select pg_temp.done();

-- One TAP line per recorded check.
select ok(
  actual is not distinct from expected or (expected = 'blocked' and actual like 'blocked%'),
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
