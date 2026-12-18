-- Who must use two-step login (migration 20261218170000_admin_mfa).
-- Creates throwaway users and rolls everything back. pgTAP output; runs under
-- `supabase test db` (pg_prove).
BEGIN;

select plan(9);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
grant all on _ids to authenticated, service_role;

-- A: company admin, S: sales, E: company admin whose access has expired,
-- G: legacy sales.administrator flag, no membership.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','S','E','G'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'mfa-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Mfa'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);
update public.sales set administrator = true where user_id = (select uid from _ids where label = 'G');
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from, effective_to)
select i.uid, 1,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label in ('A','E') then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days',
       case when i.label = 'E' then now() - interval '1 hour' end
from _ids i where i.label in ('A','S','E');

-- Asks crm_requires_mfa(target) while signed in as `caller`.
create or replace function pg_temp.asks(caller text, target text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select uid from _ids where label = caller), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    r := public.crm_requires_mfa((select uid from _ids where label = target))::text;
  exception when others then
    r := 'blocked: ' || sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

create or replace function pg_temp.service_asks(target text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  r := public.crm_requires_mfa((select uid from _ids where label = target))::text;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

-- ===================== CHECKS =====================
select is(pg_temp.asks('A', 'A'), 'true', 'a company admin must use two-step login');
select is(pg_temp.asks('S', 'S'), 'false', 'a sales user does not need two-step login');
select is(pg_temp.asks('E', 'E'), 'false', 'an admin whose access expired is not asked');
select is(pg_temp.asks('G', 'G'), 'true', 'a legacy administrator must use two-step login');
select is(pg_temp.asks('S', 'A'), 'blocked: 42501', 'a user cannot ask about someone else');
select is(pg_temp.service_asks('A'), 'true', 'the service role can ask about an admin');
select is(pg_temp.service_asks('S'), 'false', 'the service role can ask about a sales user');
select ok(
  not has_function_privilege('anon', 'public.crm_requires_mfa(uuid)', 'EXECUTE'),
  'anonymous visitors cannot call the check'
);
select ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = 'public.crm_requires_mfa(uuid)'::regprocedure),
  'the check is SECURITY DEFINER with an empty search path'
);

select * from finish();
ROLLBACK;
