-- Behaviour checks for realtime notifications (migration 20261221150000):
-- Leads board alerts on assignment and win, access-request approvers,
-- notification privacy, retention, and the scheduled jobs. Creates throwaway
-- users and rolls everything back. pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid, sid bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
grant all on _ids, _out to authenticated, service_role;
grant usage on sequence _out_n_seq to authenticated, service_role;

-- A company admin, O/P lead owners, L account manager, R requester (sales,
-- company 1); G group administrator who is a member of company 2 only;
-- D company admin with a users.manage deny exception; W sales with a
-- users.manage allow exception.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','O','P','L','R','G','D','W'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'rn-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Notify'), false, now(), now(), now());
    insert into _ids values (lbl, u, null);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);
update public.sales set administrator = true where user_id = (select uid from _ids where label = 'G');
update _ids set sid = s.id from public.sales s where s.user_id = _ids.uid;
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'G' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label in ('A','D','G') then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days'
from _ids i;
insert into public.user_permission_overrides (user_id, tenant_id, permission_key, effect, data_scope, reason, granted_by)
values ((select uid from _ids where label = 'D'), 1, 'users.manage', 'deny', 'tenant', 'test deny', (select uid from _ids where label = 'G')),
       ((select uid from _ids where label = 'W'), 1, 'users.manage', 'allow', 'tenant', 'test allow', (select uid from _ids where label = 'G'));

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.sid(lbl text) returns bigint language sql as $$ select sid from _ids where label = lbl $$;
create or replace function pg_temp.act(lbl text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select uid from _ids where label = lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.done() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.rec(name text, expected text, actual text) returns void language sql as $$
  insert into _out(check_name, expected, actual) values (name, expected, actual) $$;
create or replace function pg_temp.try(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok';
exception when others then return 'blocked: ' || sqlerrm; end $$;
-- Notifications of one type for one person about one lead (read as owner).
create or replace function pg_temp.alerts(lbl text, kind text, deal bigint) returns text language sql as $$
  select count(*)::text from public.user_notifications
   where user_id = pg_temp.uid(lbl) and notification_type = kind
     and payload ->> 'deal_id' = deal::text $$;

-- ---------- 1. Leads board: assignment ----------
do $$
declare d bigint; mine bigint;
begin
  perform pg_temp.act('A');
  insert into public.deals (name, stage, tenant_id, owner_id, sales_id)
  values ('Villa 12 MEP upgrade', 'NEW', 1, pg_temp.sid('O'), pg_temp.sid('L'))
  returning id into d;
  insert into public.deals (name, stage, tenant_id, owner_id, sales_id)
  values ('Self-owned lead', 'NEW', 1, pg_temp.sid('A'), pg_temp.sid('A'))
  returning id into mine;
  perform pg_temp.done();

  perform pg_temp.rec('new owner is told on create', '1', pg_temp.alerts('O', 'lead_assigned', d));
  perform pg_temp.rec('nobody is told about their own assignment', '0', pg_temp.alerts('A', 'lead_assigned', mine));

  perform pg_temp.act('A');
  update public.deals set owner_id = pg_temp.sid('P') where id = d;
  update public.deals set index = 3 where id = d;
  update public.deals set owner_id = pg_temp.sid('P'), name = 'Villa 12 MEP upgrade (rev)' where id = d;
  perform pg_temp.done();

  perform pg_temp.rec('reassigned owner is told once', '1', pg_temp.alerts('P', 'lead_assigned', d));
  perform pg_temp.rec('previous owner gets nothing more', '1', pg_temp.alerts('O', 'lead_assigned', d));

  -- ---------- 2. Leads board: won ----------
  perform pg_temp.act('A');
  update public.deals set stage = 'HOT' where id = d;
  update public.deals set stage = 'WON' where id = d;
  update public.deals set stage = 'WON', index = 1 where id = d;
  perform pg_temp.done();

  perform pg_temp.rec('owner is told the lead was won', '1', pg_temp.alerts('P', 'lead_won', d));
  perform pg_temp.rec('account manager is told the lead was won', '1', pg_temp.alerts('L', 'lead_won', d));
  perform pg_temp.rec('the person who moved it is not told', '0', pg_temp.alerts('A', 'lead_won', d));

  -- ---------- 3. Privacy ----------
  perform pg_temp.act('O');
  perform pg_temp.rec('a person cannot read someone else''s alerts', '0',
    (select count(*)::text from public.user_notifications where user_id = pg_temp.uid('P')));
  perform pg_temp.rec('a person reads their own alerts', '1',
    (select count(*)::text from public.user_notifications where user_id = pg_temp.uid('O')));
  perform pg_temp.rec('nobody writes alerts directly', 'blocked', split_part(pg_temp.try(format(
    'insert into public.user_notifications (tenant_id, user_id, notification_type, title) values (1, %L, ''lead_won'', ''fake'')',
    pg_temp.uid('P'))), ':', 1));
  perform pg_temp.rec('the purge job is not callable by users', 'blocked', split_part(pg_temp.try(
    'select public.crm_purge_read_notifications()'), ':', 1));
  perform pg_temp.done();
end $$;

-- ---------- 4. Access requests reach everyone who can decide them ----------
do $$
declare perm text; req bigint;
begin
  perform pg_temp.act('R');
  -- Requests name a task from the catalogue (migration 20261221180000).
  select t.task_key into perm from public.access_tasks t
   where exists (select 1 from unnest(t.includes) k
                  where not public.crm_has_permission(pg_temp.uid('R'), k, 1))
   order by t.sort_order limit 1;
  req := public.crm_request_access(1, perm, 'Testing the approver list', null);
  perform pg_temp.done();

  perform pg_temp.rec('company admin is told', '1', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('A') and payload ->> 'request_id' = req::text));
  perform pg_temp.rec('group administrator outside the company is told', '1', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('G') and payload ->> 'request_id' = req::text));
  perform pg_temp.rec('allow exception holder is told', '1', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('W') and payload ->> 'request_id' = req::text));
  perform pg_temp.rec('deny exception holder is not told', '0', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('D') and payload ->> 'request_id' = req::text));
  perform pg_temp.rec('plain sales colleague is not told', '0', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('O') and payload ->> 'request_id' = req::text));
  perform pg_temp.rec('requester is not told of their own request', '0', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('R') and payload ->> 'request_id' = req::text));

  -- Every person told can actually decide it.
  perform pg_temp.act('W');
  perform pg_temp.rec('allow exception holder can see the request', '1',
    (select count(*)::text from public.access_requests where id = req));
  perform pg_temp.done();
  perform pg_temp.act('D');
  perform pg_temp.rec('deny exception holder cannot see the request', '0',
    (select count(*)::text from public.access_requests where id = req));
  perform pg_temp.done();
end $$;

-- ---------- 5. Retention ----------
do $$
declare removed int;
begin
  insert into public.user_notifications (tenant_id, user_id, notification_type, title, read_at, created_at)
  values (1, pg_temp.uid('O'), 'test_old_read', 'old read', now() - interval '100 days', now() - interval '101 days'),
         (1, pg_temp.uid('O'), 'test_recent_read', 'recent read', now() - interval '10 days', now() - interval '11 days'),
         (1, pg_temp.uid('O'), 'test_old_unread', 'old unread', null, now() - interval '200 days');
  removed := public.crm_purge_read_notifications();
  perform pg_temp.rec('old read alert removed', '0', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('O') and notification_type = 'test_old_read'));
  perform pg_temp.rec('recent read alert kept', '1', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('O') and notification_type = 'test_recent_read'));
  perform pg_temp.rec('unread alert kept however old', '1', (select count(*)::text from public.user_notifications
    where user_id = pg_temp.uid('O') and notification_type = 'test_old_unread'));
end $$;

-- ---------- 6. Scheduled jobs ----------
select pg_temp.rec('missed calls expire every minute', '* * * * *',
  (select schedule from cron.job where jobname = 'expire-direct-calls' and active));
select pg_temp.rec('read alerts are purged nightly', '30 22 * * *',
  (select schedule from cron.job where jobname = 'purge-read-notifications' and active));
select pg_temp.rec('alerts stay in the realtime feed', '1',
  (select count(*)::text from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'user_notifications'));

-- One TAP line per recorded check.
select ok(
  actual = expected or (expected = 'blocked' and actual like 'blocked%'),
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
