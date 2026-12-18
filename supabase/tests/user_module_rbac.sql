-- Admin powers are granted only by a Super Admin; effective access matches
-- what the database enforces; CRM names survive sign-ins (migration
-- 20261218180000_admin_grant_rules). Throwaway users, rolled back. pgTAP
-- output; runs under `supabase test db` (pg_prove).
BEGIN;

select plan(20);

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _vars to authenticated, service_role;

-- S: Super Admin (all companies), C: Company Admin of Goldland (1),
-- D: another Company Admin of Goldland, E: Sales in Goldland,
-- X: Sales in Abbadi Tech (2) only.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['S','C','D','E','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'rbac-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Rbac'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.role_id(rkey text) returns bigint language sql as $$
  select id from public.access_roles where tenant_id is null and role_key = rkey $$;

insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select pg_temp.uid('S'), t, pg_temp.role_id('super_admin'), 'active', t = 1, now() - interval '1 day' from unnest(array[1,2,3]) t
union all select pg_temp.uid('C'), 1, pg_temp.role_id('company_admin'), 'active', true, now() - interval '1 day'
union all select pg_temp.uid('D'), 1, pg_temp.role_id('company_admin'), 'active', true, now() - interval '1 day'
union all select pg_temp.uid('E'), 1, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day'
union all select pg_temp.uid('X'), 2, pg_temp.role_id('sales'), 'active', true, now() - interval '1 day';

-- A Goldland custom role that can manage users.
with r as (
  insert into public.access_roles (role_key, label, description, tenant_id, is_system)
  values ('rbac_test_admin', 'RBAC test admin', '', 1, false) returning id
)
insert into _vars select 'custom_admin_role', id from r;
insert into public.access_role_permissions (role_id, permission_key, allowed, data_scope)
values ((select v from _vars where k = 'custom_admin_role'), 'users.manage', true, 'tenant'),
       ((select v from _vars where k = 'custom_admin_role'), 'contacts.list', true, 'tenant');

-- Runs `sql` as the service role (how the user-access edge function calls
-- these functions) and reports 'ok' or the error message.
create or replace function pg_temp.svc(sql text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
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

create or replace function pg_temp.assign(actor text, target text, role_id bigint, tenant bigint) returns text language sql as $$
  select pg_temp.svc(format(
    'select public.crm_assign_user_access(%L::uuid, %L::uuid, %s, array[%s]::bigint[], %s)',
    pg_temp.uid(actor), pg_temp.uid(target), role_id, tenant, tenant)) $$;

create or replace function pg_temp.override(actor text, target text, perm text, effect text) returns text language sql as $$
  select pg_temp.svc(format(
    'select public.crm_save_user_permission_override(%L::uuid, %L::uuid, 1, %L, %L, %L, %L, null)',
    pg_temp.uid(actor), pg_temp.uid(target), perm, effect, 'tenant', 'RBAC test exception')) $$;

create or replace function pg_temp.save_role(actor text, perm text) returns text language sql as $$
  select pg_temp.svc(format(
    'select public.crm_save_access_role(%L::uuid, null, 1, %L, %L, %L, %L::jsonb)',
    pg_temp.uid(actor), 'rbac_' || replace(perm, '.', '_'), 'RBAC ' || perm, '',
    json_build_array(json_build_object('permission_key', perm, 'allowed', true, 'data_scope', 'tenant'))::text)) $$;

create or replace function pg_temp.effective_count(actor text, target text, tenant bigint) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  select count(*) into n from public.crm_user_effective_access(pg_temp.uid(actor), pg_temp.uid(target)) e where e.tenant_id = tenant;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return n;
end $$;

create or replace function pg_temp.has_count(target text, tenant bigint) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  select count(*) into n from public.access_permissions p where public.crm_has_permission(pg_temp.uid(target), p.permission_key, tenant);
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return n;
end $$;

-- ===================== A Company Admin cannot grant admin powers =====================
select alike(pg_temp.assign('C', 'E', pg_temp.role_id('company_admin'), 1), 'blocked: Only a Super Admin%',
  'a Company Admin cannot make someone a Company Admin');
select alike(pg_temp.assign('C', 'E', (select v from _vars where k = 'custom_admin_role'), 1), 'blocked: Only a Super Admin%',
  'a Company Admin cannot assign a custom role that manages users');
select alike(pg_temp.override('C', 'E', 'users.manage', 'allow'), 'blocked: Only a Super Admin%',
  'a Company Admin cannot grant user management as an exception');
select alike(pg_temp.assign('C', 'D', pg_temp.role_id('sales'), 1), 'blocked: Only a Super Admin%',
  'a Company Admin cannot change another admin''s role');
select alike(pg_temp.override('C', 'D', 'contacts.delete', 'deny'), 'blocked: Only a Super Admin%',
  'a Company Admin cannot add exceptions to another admin');
select alike(pg_temp.save_role('C', 'users.manage'), 'blocked: Only a Super Admin%',
  'a Company Admin cannot create a role that manages users');

-- ===================== ...but can still manage staff =====================
select is(pg_temp.assign('C', 'E', pg_temp.role_id('viewer'), 1), 'ok',
  'a Company Admin can change a staff member''s job role');
select is(pg_temp.override('C', 'E', 'contacts.delete', 'deny'), 'ok',
  'a Company Admin can add an exception for a staff member');
select is(pg_temp.save_role('C', 'contacts.list'), 'ok',
  'a Company Admin can create an ordinary custom role');

-- ===================== A Super Admin can =====================
select is(pg_temp.assign('S', 'E', pg_temp.role_id('company_admin'), 1), 'ok',
  'a Super Admin can make someone a Company Admin');
select is(pg_temp.assign('S', 'D', pg_temp.role_id('sales'), 1), 'ok',
  'a Super Admin can change an admin''s role');
select is(pg_temp.save_role('S', 'users.manage'), 'ok',
  'a Super Admin can create a role that manages users');

-- ===================== Effective access =====================
select is(pg_temp.effective_count('C', 'D', 1), pg_temp.has_count('D', 1),
  'effective access lists exactly what crm_has_permission allows');
select ok(pg_temp.effective_count('C', 'D', 1) > 0, 'effective access is not empty for an active staff member');
select is(pg_temp.effective_count('C', 'X', 2), 0::bigint,
  'an admin sees nothing for a company they do not manage');
select is(pg_temp.effective_count('S', 'X', 2), pg_temp.has_count('X', 2),
  'a Super Admin sees the other company');
select is(pg_temp.effective_count('X', 'D', 1), 0::bigint,
  'someone without user management sees nothing');

-- ===================== Grants =====================
select ok(
  not has_function_privilege('authenticated', 'public.crm_user_effective_access(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.crm_user_effective_access(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.crm_is_super_admin(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.crm_holds_admin_grant(uuid)', 'EXECUTE'),
  'the new admin helpers are callable only by the server'
);

-- ===================== Names survive sign-ins =====================
update public.sales set first_name = 'Real', last_name = 'Name' where user_id = pg_temp.uid('X');
update auth.users set raw_user_meta_data = '{}'::jsonb, last_sign_in_at = now() where id = pg_temp.uid('X');
select is((select first_name || ' ' || last_name from public.sales where user_id = pg_temp.uid('X')), 'Real Name',
  'a sign-in does not reset a CRM name to Pending');
update auth.users set raw_user_meta_data = jsonb_build_object('first_name', 'Meta', 'last_name', 'Data') where id = pg_temp.uid('X');
select is((select first_name || ' ' || last_name from public.sales where user_id = pg_temp.uid('X')), 'Meta Data',
  'a name set on the login still flows to the CRM');

select * from finish();
ROLLBACK;
