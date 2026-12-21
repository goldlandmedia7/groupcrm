-- Behaviour checks for plain-language access tasks (migration 20261221180000):
-- the task catalogue, requesting a task, approving it grants every key the
-- task needs, guards stay in place, and alerts use plain words. Creates
-- throwaway users and rolls everything back. pgTAP output.
BEGIN;

select * from no_plan();

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _out to authenticated, service_role;
grant usage on sequence _out_n_seq to authenticated, service_role;

-- A company admin and R, S sales staff in company 1; W sales with a
-- users.manage allow exception (can decide requests, holds no invoice access).
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','R','S','W'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'at-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Task'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, 1,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label = 'A' then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days'
from _ids i;
insert into public.user_permission_overrides (user_id, tenant_id, permission_key, effect, data_scope, reason, granted_by)
values ((select uid from _ids where label = 'W'), 1, 'users.manage', 'allow', 'tenant', 'test allow', (select uid from _ids where label = 'A'));

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select uid from _ids where label = lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.svc() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
create or replace function pg_temp.try(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok';
exception when others then return 'blocked: ' || sqlerrm; end $$;
-- How many of a task's keys a person holds in company 1.
create or replace function pg_temp.held(lbl text, task text) returns text language sql as $$
  select count(*) filter (where public.crm_has_permission(pg_temp.uid(lbl), k, 1))::text || '/' || count(*)::text
    from public.access_tasks t, unnest(t.includes) k where t.task_key = task $$;

-- ---------- 1. Catalogue ----------
select pg_temp.rec('every included key is a real permission', '0',
  (select count(*)::text from public.access_tasks t, unnest(t.includes) k
    where not exists (select 1 from public.access_permissions p where p.permission_key = k)));
select pg_temp.rec('no task carries admin powers', '0',
  (select count(*)::text from public.access_tasks t, unnest(t.includes) k
    where split_part(k, '.', 1) in ('users', 'roles', 'configuration', 'audit')));
select pg_temp.rec('See quotations covers the page and the table', 'true',
  (select (includes @> array['quotes.list', 'quotations.show', 'quotations.view'])::text
     from public.access_tasks where task_key = 'quotes.list'));
select pg_temp.rec('no generic "Create audit" descriptions are left', '0',
  (select count(*)::text from public.access_permissions
    where action not in ('export', 'view')
      and description = initcap(action) || ' ' || replace(module, '_', ' ')));
select pg_temp.rec('table has row security', 'true',
  (select relrowsecurity::text from pg_class where oid = 'public.access_tasks'::regclass));

do $$
begin
  perform pg_temp.act('R');
  perform pg_temp.rec('staff can read the catalogue', 'true',
    ((select count(*) from public.access_tasks) > 20)::text);
  perform pg_temp.rec('staff cannot add tasks', 'blocked', split_part(pg_temp.try(
    'insert into public.access_tasks (task_key, label, area, includes) values (''users.manage'', ''Be admin'', ''Sales'', array[''users.manage''])'), ':', 1));
  perform pg_temp.rec('staff cannot widen a task', 'blocked', split_part(pg_temp.try(
    'update public.access_tasks set includes = includes || ''users.manage''::text where task_key = ''quotes.list'''), ':', 1));
  perform pg_temp.done();
end $$;

-- ---------- 2. Requesting ----------
do $$
declare req bigint; dup text;
begin
  perform pg_temp.act('R');
  perform pg_temp.rec('a raw permission cannot be requested', 'blocked', split_part(pg_temp.try(
    'select public.crm_request_access(1, ''invoices.delete'', ''I need this please'', null)'), ':', 1));
  perform pg_temp.rec('admin powers cannot be requested', 'blocked', split_part(pg_temp.try(
    'select public.crm_request_access(1, ''users.manage'', ''I need this please'', null)'), ':', 1));
  perform pg_temp.rec('a task already fully held is refused', 'blocked: You already have this access', pg_temp.try(
    'select public.crm_request_access(1, ''quotes.list'', ''I need this please'', null)'));
  perform pg_temp.rec('requester does not hold the task before', '0/3', pg_temp.held('R', 'invoices.list'));
  req := public.crm_request_access(1, 'invoices.list', 'Checking customer invoices', null);
  perform pg_temp.done();

  perform pg_temp.rec('approver alert names the task in plain words', '1',
    (select count(*)::text from public.user_notifications
      where user_id = pg_temp.uid('A') and payload ->> 'request_id' = req::text
        and body like 'See invoices: %' and body not like '%invoices.list%'));

  -- ---------- 3. Approving ----------
  perform pg_temp.svc();
  perform pg_temp.rec('approver lacking the access cannot approve it', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_decide_access_request(%L, %s, true, null, null)', pg_temp.uid('W'), req)), ':', 1));
  perform public.crm_decide_access_request(pg_temp.uid('A'), req, true, 'Approved for month end', null);
  perform pg_temp.done();

  perform pg_temp.rec('approving grants every key of the task', '3/3', pg_temp.held('R', 'invoices.list'));
  perform pg_temp.rec('nothing beyond the task is granted', 'false',
    public.crm_has_permission(pg_temp.uid('R'), 'invoices.create', 1)::text);
  perform pg_temp.rec('the colleague is unaffected', '0/3', pg_temp.held('S', 'invoices.list'));
  perform pg_temp.rec('the page check passes after approval', 'true',
    public.crm_has_permission(pg_temp.uid('R'), 'invoices.list', 1)::text);
  perform pg_temp.rec('decision alert names the task in plain words', '1',
    (select count(*)::text from public.user_notifications
      where user_id = pg_temp.uid('R') and payload ->> 'request_id' = req::text
        and body like 'See invoices%' and body not like '%invoices.list%'));
  perform pg_temp.rec('audit records every key granted', '3',
    (select jsonb_array_length(details -> 'granted_keys')::text from public.user_access_audit_events
      where action = 'access_request.approved' and (details ->> 'request_id')::bigint = req));

  -- A key the role already gives is not turned into an exception.
  perform pg_temp.rec('no exception is written for keys the role gives', '0',
    (select count(*)::text from public.user_permission_overrides
      where user_id = pg_temp.uid('R') and permission_key like 'quot%'));
end $$;

-- One TAP line per recorded check.
select ok(
  actual = expected or (expected = 'blocked' and actual like 'blocked%'),
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
