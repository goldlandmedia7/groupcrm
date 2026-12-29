-- Who may change tags and the favicon exclusion list (migration 20261229150000).
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
grant all on _ids to authenticated;

-- editor: company admin in company 1. ended: the same, but access has ended.
-- blocked: the same, with contact changes denied. suspended: account suspended.
-- super: administrator without a membership.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['editor','ended','blocked','suspended','super'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'tag-test-' || lbl || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
end $$;
update public.sales s
   set status = case when i.label = 'suspended' then 'suspended' else 'active' end,
       disabled = (i.label = 'suspended'),
       administrator = (i.label = 'super')
  from _ids i where s.user_id = i.uid;
insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from, effective_to)
select i.uid, 1,
       (select id from public.access_roles r where r.tenant_id is null and r.role_key = 'company_admin'),
       'active', true, now() - interval '10 days',
       case when i.label = 'ended' then now() - interval '2 days' end
from _ids i where i.label <> 'super';
insert into public.user_permission_overrides (user_id, tenant_id, permission_key, effect, reason, granted_by)
select i.uid, 1, k, 'deny', 'tag rules test', (select uid from _ids where label = 'super')
from _ids i, unnest(array['contacts.create', 'contacts.edit']) k
where i.label = 'blocked';

-- Rows affected when sql runs as lbl, or 'blocked' when it is refused.
create or replace function pg_temp.affected(lbl text, sql text) returns text language plpgsql as $$
declare n integer; outcome text;
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select uid from _ids where label = lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute sql;
    get diagnostics n = row_count;
    outcome := n::text;
  exception when insufficient_privilege then outcome := 'blocked';
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return outcome;
end $$;

insert into public.tags (name, color) values ('tag-test-base', '#eeeeee');

create temp table _checks on commit drop as
select * from (values
  (1, 'editor', 'add a tag', '1'), (2, 'super', 'add a tag', '1'),
  (3, 'ended', 'add a tag', 'blocked'), (4, 'blocked', 'add a tag', 'blocked'),
  (5, 'suspended', 'add a tag', 'blocked'),
  (6, 'editor', 'change a tag', '1'), (7, 'super', 'change a tag', '1'),
  (8, 'ended', 'change a tag', '0'), (9, 'blocked', 'change a tag', '0'),
  (10, 'suspended', 'change a tag', '0'),
  (11, 'editor', 'delete a tag', '0'), (12, 'ended', 'delete a tag', '0'),
  (13, 'super', 'delete a tag', '1'),
  (14, 'editor', 'add an excluded domain', 'blocked'),
  (15, 'editor', 'change an excluded domain', 'blocked'),
  (16, 'editor', 'delete an excluded domain', 'blocked')
) t(n, who, what, expected);

select is(
  pg_temp.affected(who, case what
    when 'add a tag' then format('insert into public.tags (name, color) values (%L, ''#ffffff'')', 'tag-test-' || who)
    when 'change a tag' then 'update public.tags set color = ''#000000'' where name = ''tag-test-base'''
    when 'delete a tag' then 'delete from public.tags where name = ''tag-test-base'''
    when 'add an excluded domain' then 'insert into public.favicons_excluded_domains (domain) values (''example.invalid'')'
    when 'change an excluded domain' then 'update public.favicons_excluded_domains set domain = domain where domain = ''example.invalid'''
    else 'delete from public.favicons_excluded_domains where domain = ''example.invalid''' end),
  expected, who || ': ' || what)
from _checks order by n;

select is(pg_temp.affected('editor', 'select public.get_domain_favicon(''example.com'')'), '1',
  'a signed-in person can still look up a favicon');
select is(pg_temp.affected('ended', 'select 1 from public.tags where name = ''tag-test-editor'''), '1',
  'reading tags is unchanged');

select * from finish();
ROLLBACK;
