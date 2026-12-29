-- Behaviour checks for the user lifecycle (migration 20261218160000):
-- dated access, expiry, temporary windows, offboarding with handover, access
-- requests and access reviews. Creates throwaway users and rolls everything
-- back. pgTAP output; runs under `supabase test db` (pg_prove).
BEGIN;

select * from no_plan();

-- ===================== TEST FIXTURES (rolled back) =====================
create temp table _ids(label text primary key, uid uuid, sid bigint) on commit drop;
create temp table _out(n serial, check_name text, expected text, actual text) on commit drop;
create temp table _vars(k text primary key, v bigint) on commit drop;
grant all on _ids, _out, _vars to authenticated, service_role;
grant usage on sequence _out_n_seq to authenticated, service_role;

do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','H','L','X','T'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'lc-test-' || lower(lbl) || '@example.invalid', jsonb_build_object('first_name', lbl, 'last_name', 'Life'), false, now(), now(), now());
    insert into _ids values (lbl, u, null);
  end loop;
end $$;
update public.sales set status = 'active', disabled = false, administrator = false where user_id in (select uid from _ids);
update _ids set sid = s.id from public.sales s where s.user_id = _ids.uid;
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
select i.uid, case when i.label = 'X' then 2 else 1 end,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key =
          case when i.label in ('A','X') then 'company_admin' else 'sales' end),
       'active', true, now() - interval '2 days'
from _ids i;
update public.tenant_memberships set manager_user_id = (select uid from _ids where label='L')
 where user_id = (select uid from _ids where label='T');

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.sid(lbl text) returns bigint language sql as $$ select sid from _ids where label = lbl $$;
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
create or replace function pg_temp.can(lbl text, perm text, tid bigint) returns text language plpgsql as $$
declare r boolean;
begin perform pg_temp.act(lbl); r := public.crm_has_permission(pg_temp.uid(lbl), perm, tid); perform pg_temp.done(); return r::text; end $$;

-- ---------- 1. dated access ----------
do $$
declare n int;
begin
  perform pg_temp.rec('T can list contacts while live', 'true', pg_temp.can('T', 'contacts.list', 1));
  update public.tenant_memberships set effective_to = now() - interval '1 hour' where user_id = pg_temp.uid('T');
  perform pg_temp.rec('expired membership loses access at once', 'false', pg_temp.can('T', 'contacts.list', 1));
  perform pg_temp.act('T');
  perform pg_temp.rec('expired membership is not a tenant member', 'false', public.crm_is_tenant_member(1)::text);
  perform pg_temp.rec('expired membership has no scope', 'null', coalesce(public.crm_permission_scope(pg_temp.uid('T'), 'contacts.list', 1), 'null'));
  perform pg_temp.rec('expired membership: no permissions listed', '0', (select count(*) from public.crm_my_permissions() where tenant_id = 1)::text);
  perform pg_temp.done();
  perform pg_temp.act('L');
  perform pg_temp.rec('manager team excludes expired report', 'false', (pg_temp.uid('T') = any(public.crm_scope_user_ids(pg_temp.uid('L'), 1, 'team')))::text);
  perform pg_temp.done();
  perform pg_temp.act('A');
  perform pg_temp.rec('expired person not assignable', '0', (select count(*) from public.crm_assignable_users(1, 'tasks.create') where user_id = pg_temp.uid('T'))::text);
  perform pg_temp.done();

  update public.tenant_memberships set effective_from = now() + interval '1 day', effective_to = null where user_id = pg_temp.uid('T');
  perform pg_temp.rec('future-dated membership has no access yet', 'false', pg_temp.can('T', 'contacts.list', 1));
  perform pg_temp.rec('window check rejects end before start', 'blocked', split_part(pg_temp.try(format(
    'update public.tenant_memberships set effective_to = now() where user_id = %L', pg_temp.uid('T'))), ':', 1));

  update public.tenant_memberships set effective_from = now() - interval '2 days', effective_to = now() - interval '1 minute' where user_id = pg_temp.uid('T');
  perform pg_temp.act('A');
  n := public.crm_expire_memberships();
  perform pg_temp.done();
  perform pg_temp.rec('sweep ends expired memberships', 'true', (n >= 1)::text);
  perform pg_temp.rec('expired row is ended', 'ended', (select status from public.tenant_memberships where user_id = pg_temp.uid('T')));
  perform pg_temp.rec('expired person notified', '1', (select count(*) from public.user_notifications where user_id = pg_temp.uid('T') and notification_type = 'access_expired')::text);
  perform pg_temp.rec('manager notified of expiry', '1', (select count(*) from public.user_notifications where user_id = pg_temp.uid('L') and notification_type = 'access_expired')::text);
  perform pg_temp.rec('expiry audited', '1', (select count(*) from public.user_access_audit_events where target_user_id = pg_temp.uid('T') and action = 'user.access.expired')::text);
  perform pg_temp.act('A');
  perform pg_temp.rec('second sweep finds nothing new for T', '0', (select count(*) from public.tenant_memberships where user_id = pg_temp.uid('T') and status = 'active')::text);
  perform pg_temp.done();
end $$;

-- ---------- 2. temporary access window ----------
do $$
begin
  perform pg_temp.act('A');
  perform pg_temp.rec('signed-in users cannot set windows directly', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_set_membership_window(%L, %L, array[1]::bigint[], now() + interval ''5 days'')', pg_temp.uid('A'), pg_temp.uid('H'))), ':', 1));
  perform pg_temp.done();
  perform pg_temp.svc();
  perform pg_temp.rec('window over 180 days refused', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_set_membership_window(%L, %L, array[1]::bigint[], now() + interval ''200 days'')', pg_temp.uid('A'), pg_temp.uid('H'))), ':', 1));
  perform pg_temp.rec('window in the past refused', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_set_membership_window(%L, %L, array[1]::bigint[], now() - interval ''1 day'')', pg_temp.uid('A'), pg_temp.uid('H'))), ':', 1));
  perform pg_temp.rec('admin of another company refused', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_set_membership_window(%L, %L, array[1]::bigint[], now() + interval ''5 days'')', pg_temp.uid('X'), pg_temp.uid('H'))), ':', 1));
  perform pg_temp.rec('3-day temporary access saved', 'ok', pg_temp.try(format(
    'select public.crm_set_membership_window(%L, %L, array[1]::bigint[], now() + interval ''3 days'')', pg_temp.uid('A'), pg_temp.uid('H'))));
  perform pg_temp.done();
  perform pg_temp.rec('membership marked temporary', 'true', (select is_temporary from public.tenant_memberships where user_id = pg_temp.uid('H') and tenant_id = 1)::text);
  perform pg_temp.rec('temporary member keeps access before the end', 'true', pg_temp.can('H', 'contacts.list', 1));
  perform pg_temp.act('H');
  perform public.crm_expire_memberships();
  perform public.crm_expire_memberships();
  perform pg_temp.done();
  perform pg_temp.rec('7-day warning sent once', '1', (select count(*) from public.user_notifications where user_id = pg_temp.uid('H') and notification_type = 'access_expiring')::text);
  perform pg_temp.svc();
  perform public.crm_set_membership_window(pg_temp.uid('A'), pg_temp.uid('H'), array[1]::bigint[], null);
  perform pg_temp.done();
  perform pg_temp.rec('clearing the window makes access permanent', 'false null', (select is_temporary::text || ' ' || coalesce(effective_to::text, 'null') from public.tenant_memberships where user_id = pg_temp.uid('H') and tenant_id = 1));
end $$;

-- ---------- 3. offboarding ----------
do $$
declare counts jsonb; preview jsonb; cid bigint; tid bigint;
begin
  update public.tenant_memberships set status = 'active', effective_to = null where user_id = pg_temp.uid('T');
  insert into public.contacts (first_name, last_name, sales_id, tenant_id) values ('Lc', 'Contact', pg_temp.sid('L'), 1) returning id into cid;
  insert into _vars values ('contact', cid);
  insert into public.leads (tenant_id, title, owner_id) values (1, 'Villa fit-out lead', pg_temp.sid('L'));
  insert into public.task_recurrences (tenant_id, title, assignee_user_id, weekdays, created_by)
    values (1, 'Daily site photo', pg_temp.uid('L'), array[1,2,3,4,5], pg_temp.uid('A'));
  perform pg_temp.act('A');
  insert into public.tasks (tenant_id, text, assignee_user_id, due_date, type)
    values (1, 'Send BOQ to client', pg_temp.uid('L'), now() + interval '1 day', 'none') returning id into tid;
  perform pg_temp.done();
  insert into _vars values ('task', tid);

  perform pg_temp.act('A');
  perform pg_temp.rec('signed-in users cannot call offboarding directly', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_offboard_user(%L, %L, %L, ''Left the company'')', pg_temp.uid('A'), pg_temp.uid('L'), pg_temp.uid('H'))), ':', 1));
  perform pg_temp.done();

  perform pg_temp.svc();
  preview := public.crm_offboarding_preview(pg_temp.uid('A'), pg_temp.uid('L'));
  perform pg_temp.rec('preview counts open work', '1 1 1 1 1', (preview->>'leads') || ' ' || (preview->>'contacts') || ' ' || (preview->>'tasks') || ' ' || (preview->>'recurring_tasks') || ' ' || (preview->>'direct_reports'));
  perform pg_temp.rec('cannot offboard yourself', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_offboard_user(%L, %L, %L, ''Left the company'')', pg_temp.uid('A'), pg_temp.uid('A'), pg_temp.uid('H'))), ':', 1));
  perform pg_temp.rec('handover must be someone else', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_offboard_user(%L, %L, %L, ''Left the company'')', pg_temp.uid('A'), pg_temp.uid('L'), pg_temp.uid('L'))), ':', 1));
  perform pg_temp.rec('handover outside the company refused', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_offboard_user(%L, %L, %L, ''Left the company'')', pg_temp.uid('A'), pg_temp.uid('L'), pg_temp.uid('X'))), ':', 1));
  perform pg_temp.rec('reason required', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_offboard_user(%L, %L, %L, ''bye'')', pg_temp.uid('A'), pg_temp.uid('L'), pg_temp.uid('H'))), ':', 1));
  perform pg_temp.rec('admin of another company refused', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_offboard_user(%L, %L, %L, ''Left the company'')', pg_temp.uid('X'), pg_temp.uid('L'), pg_temp.uid('H'))), ':', 1));
  counts := public.crm_offboard_user(pg_temp.uid('A'), pg_temp.uid('L'), pg_temp.uid('H'), 'Resigned, last day today');
  perform pg_temp.done();

  perform pg_temp.rec('offboarding reports moved counts', '1 1 1 1', (counts->>'leads') || ' ' || (counts->>'contacts') || ' ' || (counts->>'tasks') || ' ' || (counts->>'recurring_tasks'));
  perform pg_temp.rec('contact moved to handover', 'true', ((select sales_id from public.contacts where id = cid) = pg_temp.sid('H'))::text);
  perform pg_temp.rec('lead moved to handover', '1', (select count(*) from public.leads where owner_id = pg_temp.sid('H') and title = 'Villa fit-out lead')::text);
  perform pg_temp.rec('open task moved to handover', 'true', ((select assignee_user_id from public.tasks where id = tid) = pg_temp.uid('H'))::text);
  perform pg_temp.rec('task sales_id follows assignee', 'true', ((select sales_id from public.tasks where id = tid) = pg_temp.sid('H'))::text);
  perform pg_temp.rec('recurrence moved', '1', (select count(*) from public.task_recurrences where assignee_user_id = pg_temp.uid('H') and title = 'Daily site photo')::text);
  perform pg_temp.rec('reports now report to handover', 'true', ((select manager_user_id from public.tenant_memberships where user_id = pg_temp.uid('T')) = pg_temp.uid('H'))::text);
  perform pg_temp.rec('leaver memberships ended', '0', (select count(*) from public.tenant_memberships where user_id = pg_temp.uid('L') and status = 'active')::text);
  perform pg_temp.rec('leaver account deactivated', 'deactivated true', (select status || ' ' || disabled from public.sales where user_id = pg_temp.uid('L')));
  perform pg_temp.rec('leaver has no access', 'false', pg_temp.can('L', 'contacts.list', 1));
  perform pg_temp.rec('offboarding audited with reason', 'Resigned, last day today', (select details->>'reason' from public.user_access_audit_events where target_user_id = pg_temp.uid('L') and action = 'user.offboarded'));
  perform pg_temp.rec('handover notified', '1', (select count(*) from public.user_notifications where user_id = pg_temp.uid('H') and notification_type = 'handover')::text);
end $$;

-- ---------- 4. access requests ----------
do $$
declare rid bigint; r text;
begin
  perform pg_temp.rec('H lacks invoices.list (precondition)', 'false', pg_temp.can('H', 'invoices.list', 1));
  perform pg_temp.rec('A holds invoices.list (precondition)', 'true', pg_temp.can('A', 'invoices.list', 1));
  perform pg_temp.act('H');
  rid := public.crm_request_access(1, 'invoices.list', 'Need to check an unpaid invoice', now() + interval '10 days');
  perform pg_temp.rec('duplicate pending request refused', 'blocked', split_part(pg_temp.try('select public.crm_request_access(1, ''invoices.list'', ''Again please, same thing'')'), ':', 1));
  perform pg_temp.rec('request in another company refused', 'blocked', split_part(pg_temp.try('select public.crm_request_access(2, ''invoices.list'', ''Need access in company two'')'), ':', 1));
  perform pg_temp.rec('request for access already held refused', 'blocked', split_part(pg_temp.try('select public.crm_request_access(1, ''contacts.list'', ''Need to see contacts'')'), ':', 1));
  perform pg_temp.rec('short reason refused', 'blocked', split_part(pg_temp.try('select public.crm_request_access(1, ''portals.list'', ''pls'')'), ':', 1));
  perform pg_temp.rec('direct insert refused', 'blocked', split_part(pg_temp.try(format(
    'insert into public.access_requests (tenant_id, requester_user_id, permission_key, reason) values (1, %L, ''portals.list'', ''Direct insert attempt'')', pg_temp.uid('H'))), ':', 1));
  perform pg_temp.rec('requester sees own request', '1', (select count(*) from public.access_requests where id = rid)::text);
  perform pg_temp.done();
  insert into _vars values ('req', rid);
  perform pg_temp.rec('approver notified', 'true', ((select count(*) from public.user_notifications where user_id = pg_temp.uid('A') and notification_type = 'access_request') >= 1)::text);
  perform pg_temp.act('X');
  perform pg_temp.rec('other company admin cannot see request', '0', (select count(*) from public.access_requests where id = rid)::text);
  perform pg_temp.done();
  perform pg_temp.act('A');
  perform pg_temp.rec('company admin sees request', '1', (select count(*) from public.access_requests where id = rid)::text);
  perform pg_temp.rec('signed-in users cannot decide directly', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_decide_access_request(%L, %s, true, null, null)', pg_temp.uid('A'), rid)), ':', 1));
  perform pg_temp.done();

  perform pg_temp.svc();
  perform pg_temp.rec('requester cannot decide own request', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_decide_access_request(%L, %s, true, null, null)', pg_temp.uid('H'), rid)), ':', 1));
  perform pg_temp.rec('other company admin cannot decide', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_decide_access_request(%L, %s, true, null, null)', pg_temp.uid('X'), rid)), ':', 1));
  perform pg_temp.rec('decline needs a note', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_decide_access_request(%L, %s, false, '' '', null)', pg_temp.uid('A'), rid)), ':', 1));
  perform pg_temp.rec('approval for 10 days', 'ok', pg_temp.try(format(
    'select public.crm_decide_access_request(%L, %s, true, ''OK for the audit'', now() + interval ''10 days'')', pg_temp.uid('A'), rid)));
  perform pg_temp.rec('cannot decide twice', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_decide_access_request(%L, %s, false, ''changed mind'', null)', pg_temp.uid('A'), rid)), ':', 1));
  perform pg_temp.done();
  perform pg_temp.rec('request approved', 'approved', (select status from public.access_requests where id = rid));
  perform pg_temp.rec('approved access works', 'true', pg_temp.can('H', 'invoices.list', 1));
  perform pg_temp.rec('grant is time-limited', 'true', ((select expires_at from public.user_permission_overrides where user_id = pg_temp.uid('H') and permission_key = 'invoices.list') is not null)::text);
  perform pg_temp.rec('requester told of approval', 'true', ((select count(*) from public.user_notifications where user_id = pg_temp.uid('H') and notification_type = 'access_request') >= 1)::text);

  perform pg_temp.act('H');
  rid := public.crm_request_access(1, 'portals.list', 'Need to see the portals');
  perform pg_temp.rec('requester can cancel', 'ok', pg_temp.try(format('select public.crm_cancel_access_request(%s)', rid)));
  perform pg_temp.done();
  perform pg_temp.act('A');
  perform pg_temp.rec('others cannot cancel', 'blocked', split_part(pg_temp.try(format('select public.crm_cancel_access_request(%s)', (select v from _vars where k = 'req'))), ':', 1));
  perform pg_temp.done();
end $$;

-- ---------- 5. access reviews ----------
do $$
declare rv bigint; rv2 bigint; item record; total int;
begin
  -- Real reviews may be open on the database under test; start from a clean
  -- slate inside this (rolled back) transaction.
  update public.access_reviews set completed_at = now() where tenant_id = 1 and completed_at is null;
  perform pg_temp.act('H');
  perform pg_temp.rec('staff cannot start a review', 'blocked', split_part(pg_temp.try('select public.crm_start_access_review(1)'), ':', 1));
  perform pg_temp.rec('staff cannot read reviews', '0', (select count(*) from public.access_reviews)::text);
  perform pg_temp.done();
  perform pg_temp.act('A');
  rv := public.crm_start_access_review(1);
  rv2 := public.crm_start_access_review(1);
  perform pg_temp.rec('one open review per company', 'true', (rv = rv2)::text);
  select count(*) into total from public.access_review_items where review_id = rv;
  perform pg_temp.rec('review lists live members only', 'true',
    (total = (select count(*) from public.tenant_memberships m where m.tenant_id = 1 and m.status = 'active'
               and public.crm_membership_live(m.effective_from, m.effective_to)))::text);
  perform pg_temp.rec('ended leaver not in review', '0', (select count(*) from public.access_review_items where review_id = rv and user_id = pg_temp.uid('L'))::text);
  perform pg_temp.rec('cannot revoke own access', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_review_access_item(%s, ''revoke'', ''testing self'')', (select id from public.access_review_items where review_id = rv and user_id = pg_temp.uid('A')))), ':', 1));
  perform pg_temp.rec('revoke needs a reason', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_review_access_item(%s, ''revoke'', '''')', (select id from public.access_review_items where review_id = rv and user_id = pg_temp.uid('H')))), ':', 1));
  perform pg_temp.rec('revoke H', 'ok', pg_temp.try(format(
    'select public.crm_review_access_item(%s, ''revoke'', ''Moved to the other company'')', (select id from public.access_review_items where review_id = rv and user_id = pg_temp.uid('H')))));
  for item in select id from public.access_review_items where review_id = rv and decision is null loop
    perform public.crm_review_access_item(item.id, 'keep', null);
  end loop;
  perform pg_temp.rec('review completes when every item is decided', 'true', ((select completed_at from public.access_reviews where id = rv) is not null)::text);
  perform pg_temp.rec('completed review is locked', 'blocked', split_part(pg_temp.try(format(
    'select public.crm_review_access_item(%s, ''keep'', null)', (select id from public.access_review_items where review_id = rv limit 1))), ':', 1));
  perform pg_temp.done();
  perform pg_temp.rec('revoked membership ended', 'ended', (select status from public.tenant_memberships where user_id = pg_temp.uid('H') and tenant_id = 1));
  perform pg_temp.rec('revoked person has no company access', 'false', pg_temp.can('H', 'contacts.list', 1));
  perform pg_temp.act('X');
  perform pg_temp.rec('other company admin cannot read review items', '0', (select count(*) from public.access_review_items where review_id = rv)::text);
  perform pg_temp.done();
end $$;

-- ---------- 6. permission equivalence for a real admin ----------
do $$
declare mism int;
begin
  perform pg_temp.act('A');
  select count(*) into mism from public.crm_my_permissions() p
   where not public.crm_has_permission(pg_temp.uid('A'), p.permission_key, p.tenant_id);
  perform pg_temp.done();
  perform pg_temp.rec('my_permissions agrees with has_permission', '0', mism::text);
end $$;

-- One TAP line per recorded check.
select ok(
  actual = expected or (expected = 'blocked' and actual like 'blocked%'),
  format('%s (expected %s, got %s)', check_name, expected, actual)
)
from _out order by n;

select * from finish();
ROLLBACK;
