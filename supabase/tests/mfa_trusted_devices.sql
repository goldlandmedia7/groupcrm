-- Trusted devices for two-step login (migration 20261219230000). Throwaway
-- users, rolled back. pgTAP output; runs under `supabase test db`.
BEGIN;

select plan(16);

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _tok(k text primary key, v text) on commit drop;
grant all on _ids, _tok to authenticated, anon;

do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','B'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'trust-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Trust'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.tok(key text) returns text language sql as $$ select v from _tok where k = key $$;
create or replace function pg_temp.keep(key text, val text) returns text language plpgsql as $$
begin
  if val ~ '^[0-9a-f]{64}$' then insert into _tok values (key, val) on conflict (k) do update set v = excluded.v; end if;
  return val;
end $$;

-- Runs `sql` as the user at assurance level `aal`; first column as text,
-- 'ok' when none, or the error.
create or replace function pg_temp.run_as(lbl text, aal text, sql text) returns text language plpgsql as $$
declare r text;
begin
  if lbl = 'anon' then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated', 'aal', aal)::text, true);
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

-- ===================== TRUSTING A DEVICE =====================
select is(pg_temp.run_as('A', 'aal1', 'select public.crm_trust_this_device(''Chrome'')'),
  'blocked: Enter your authenticator code first', 'a browser cannot be trusted before the code is entered');
select ok(pg_temp.keep('a1', pg_temp.run_as('A', 'aal2', 'select public.crm_trust_this_device(''Chrome on Windows'')')) ~ '^[0-9a-f]{64}$',
  'after the code, the browser gets a trust token');
select is((select count(*)::int from public.mfa_trusted_devices where user_id = pg_temp.uid('A') and token_hash = pg_temp.tok('a1')), 0,
  'the token itself is never stored, only its hash');

-- ===================== USING IT =====================
select is(pg_temp.run_as('A', 'aal1', format('select public.crm_is_trusted_device(%L)', pg_temp.tok('a1'))), 'true',
  'the trusted browser skips the code at the next sign-in');
select is(pg_temp.run_as('B', 'aal1', format('select public.crm_is_trusted_device(%L)', pg_temp.tok('a1'))), 'false',
  'someone else cannot use another person''s token');
select is(pg_temp.run_as('A', 'aal1', 'select public.crm_is_trusted_device(''' || repeat('0', 64) || ''')'), 'false',
  'a made-up token is refused');
select is(pg_temp.run_as('anon', null, format('select public.crm_is_trusted_device(%L)', pg_temp.tok('a1'))) like 'blocked: permission denied%', true,
  'anonymous visitors cannot check tokens');
select is(pg_temp.run_as('A', 'aal1', format('select public.crm_trusted_device_valid(%L, %L)', pg_temp.uid('A'), pg_temp.tok('a1'))) like 'blocked: permission denied%', true,
  'the check for any user is for the server only');

-- ===================== WHAT PEOPLE SEE =====================
select is(pg_temp.run_as('A', 'aal1', 'select label from public.mfa_trusted_devices'), 'Chrome on Windows',
  'people see their own trusted devices');
select is(pg_temp.run_as('B', 'aal1', 'select count(*) from public.mfa_trusted_devices'), '0',
  'nobody sees another person''s devices');
select ok(pg_temp.run_as('A', 'aal1', 'select token_hash from public.mfa_trusted_devices') like 'blocked: permission denied%',
  'the stored hashes are not readable');
select ok(pg_temp.run_as('A', 'aal2', format('insert into public.mfa_trusted_devices (user_id, token_hash) values (%L, ''x'')', pg_temp.uid('A'))) like 'blocked: permission denied%',
  'devices cannot be added directly');

-- ===================== EXPIRY AND FORGETTING =====================
update public.mfa_trusted_devices set expires_at = now() - interval '1 minute' where user_id = pg_temp.uid('A');
select is(pg_temp.run_as('A', 'aal1', format('select public.crm_is_trusted_device(%L)', pg_temp.tok('a1'))), 'false',
  'trust ends after 30 days');
select ok(pg_temp.keep('a2', pg_temp.run_as('A', 'aal2', 'select public.crm_trust_this_device(''Phone'')')) ~ '^[0-9a-f]{64}$', 'a device can be trusted again');
select is(pg_temp.run_as('B', 'aal1', 'select public.crm_forget_trusted_devices()') || '|' ||
          pg_temp.run_as('A', 'aal1', format('select public.crm_is_trusted_device(%L)', pg_temp.tok('a2'))),
  '0|true', 'forgetting devices only affects your own');
select is(pg_temp.run_as('A', 'aal1', 'select public.crm_forget_trusted_devices()') || '|' ||
          pg_temp.run_as('A', 'aal1', format('select public.crm_is_trusted_device(%L)', pg_temp.tok('a2'))),
  '2|false', 'after "Forget devices" (the expired one included) the code is asked again');

select * from finish();
ROLLBACK;
