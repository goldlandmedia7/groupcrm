-- Behaviour checks for push notifications (migration 20261223120000):
-- who can see, save and remove device subscriptions, and when a new alert
-- asks the push-send function to deliver it. Creates throwaway users and Vault
-- entries and rolls everything back, so no request is ever sent.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _out to authenticated, anon;
grant usage on sequence _out_n_seq to authenticated, anon;

-- P and Q each own devices; R never turns notifications on.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['P','Q','R'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'wp-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Push'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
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
create or replace function pg_temp.save(endpoint text) returns text language sql as $$
  select pg_temp.try(format(
    'select public.crm_save_push_subscription(%L, %L, %L, %L)',
    endpoint, repeat('k', 87), repeat('a', 22), 'Test browser')) $$;
create or replace function pg_temp.mine() returns text language sql as $$
  select count(*)::text from public.push_subscriptions $$;
-- Removes every device the current person can delete; returns how many.
create or replace function pg_temp.remove_all() returns text language plpgsql as $$
declare n int;
begin delete from public.push_subscriptions; get diagnostics n = row_count; return n::text; end $$;
create or replace function pg_temp.notify(lbl text) returns uuid language sql as $$
  insert into public.user_notifications (tenant_id, user_id, notification_type, title, body)
  values (1, pg_temp.uid(lbl), 'task_assigned', 'Task assigned', 'Survey the site')
  returning id $$;
create or replace function pg_temp.queued() returns text language sql as $$
  select count(*)::text from net.http_request_queue where url = 'https://push.example.invalid/push-send' $$;

-- ---------- 1. Saving and seeing devices ----------
select pg_temp.act('P');
select pg_temp.rec('a person saves this device', 'ok', pg_temp.save('https://push.example.invalid/device-1'));
select pg_temp.rec('a person sees their own device', '1', pg_temp.mine());
select pg_temp.rec('saving the same device again keeps one row', 'ok', pg_temp.save('https://push.example.invalid/device-1'));
select pg_temp.rec('still one device', '1', pg_temp.mine());
select pg_temp.rec('an address that is not https is refused', 'blocked', pg_temp.save('http://push.example.invalid/device-2'));
select pg_temp.done();

select pg_temp.act('Q');
select pg_temp.rec('another person cannot see it', '0', pg_temp.mine());
select pg_temp.rec('no direct insert', 'blocked', pg_temp.try(format(
  'insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret) values (%L, %L, %L, %L)',
  pg_temp.uid('Q'), 'https://push.example.invalid/device-3', repeat('k', 87), repeat('a', 22))));
select pg_temp.rec('no direct update', 'blocked', pg_temp.try(
  'update public.push_subscriptions set failure_count = 0'));
select pg_temp.rec('cannot remove someone else''s device', '0', pg_temp.remove_all());
select pg_temp.rec('cannot run the push trigger function', 'blocked', pg_temp.try(
  'select public.crm_push_notification()'));
-- The same browser signed in as Q now belongs to Q only.
select pg_temp.rec('a browser that changes hands moves to the new person', 'ok', pg_temp.save('https://push.example.invalid/device-1'));
select pg_temp.rec('the new person sees it', '1', pg_temp.mine());
select pg_temp.done();

select pg_temp.act('P');
select pg_temp.rec('the previous person no longer has it', '0', pg_temp.mine());
select pg_temp.done();

select pg_temp.anon();
select pg_temp.rec('signed-out visitors cannot save', 'blocked', pg_temp.save('https://push.example.invalid/device-4'));
select pg_temp.rec('signed-out visitors cannot read', 'blocked', pg_temp.try('select 1 from public.push_subscriptions'));
select pg_temp.done();

select pg_temp.rec('the table has row security on', 'true',
  (select relrowsecurity::text from pg_class where oid = 'public.push_subscriptions'::regclass));

-- ---------- 2. Asking the push function to deliver ----------
-- Before Vault holds the function's address, a new alert is saved and nothing is sent.
select pg_temp.rec('alert saved while push is not set up', 'ok', pg_temp.try('select pg_temp.notify(''Q'')'));
select pg_temp.rec('nothing is sent while push is not set up', '0', pg_temp.queued());

select vault.create_secret('https://push.example.invalid/push-send', 'push_function_url');
select vault.create_secret('test-shared-secret', 'push_webhook_secret');

select pg_temp.notify('R');
select pg_temp.rec('nothing is sent for a person without devices', '0', pg_temp.queued());

create temp table _sent on commit drop as select pg_temp.notify('Q') as id;
select pg_temp.rec('one request for a person with a device', '1', pg_temp.queued());
select pg_temp.rec('the request carries only the alert id', (select jsonb_build_object('notification_id', id)::text from _sent),
  (select convert_from(body, 'utf8')::jsonb::text from net.http_request_queue
    where url = 'https://push.example.invalid/push-send' order by id desc limit 1));
select pg_temp.rec('the request carries the shared secret', 'test-shared-secret',
  (select headers ->> 'x-push-secret' from net.http_request_queue
    where url = 'https://push.example.invalid/push-send' order by id desc limit 1));

-- ---------- 3. Removing a device ----------
select pg_temp.act('Q');
select pg_temp.rec('a person removes their own device', '1', pg_temp.remove_all());
select pg_temp.done();

-- One TAP line per recorded check.
select ok(
  actual = expected or (expected = 'blocked' and actual like 'blocked%'),
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
