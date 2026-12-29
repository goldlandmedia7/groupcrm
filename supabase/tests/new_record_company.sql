-- New contacts, organisations and deals go to the right company (migration 20261230180000).
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid, sale bigint) on commit drop;
grant all on _ids to authenticated;

-- C sells for Casavera (3), A for Abbadi (2), M for Goldland and Casavera (1 and 3).
-- X has no company.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['C','A','M','X'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'newrecord-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u, (select id from public.sales where user_id = u));
  end loop;
  update public.sales s set status = 'active', disabled = false, administrator = false from _ids i where s.user_id = i.uid;
  delete from public.tenant_memberships m using _ids i where m.user_id = i.uid;
  insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
  select i.uid, v.tenant,
         (select r.id from public.access_roles r where r.tenant_id is null and r.role_key = 'sales'),
         'active', v.main, now() - interval '10 days'
    from _ids i join (values ('C', 3, true), ('A', 2, true), ('M', 1, true), ('M', 3, false)) v(lbl, tenant, main) on v.lbl = i.label;
end $$;

create or replace function pg_temp.run(lbl text, sql text) returns text language plpgsql as $$
declare outcome text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select uid from _ids where label = lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute sql into outcome;
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return coalesce(outcome, 'none');
end $$;

-- Adds a record as the person; "tenant" is left out when null, as an older app would.
create or replace function pg_temp.add(lbl text, kind text, tenant bigint default null) returns text language sql as $$
  select pg_temp.run(lbl, format('insert into public.%s (%s, sales_id%s) values (%s, %s%s) returning tenant_id',
    kind,
    case kind when 'contacts' then 'first_name, last_name' when 'deals' then 'name, stage' else 'name' end,
    case when tenant is null then '' else ', tenant_id' end,
    case kind when 'contacts' then '''N'', ''R''' when 'deals' then '''NR'', ''new''' else '''NR''' end,
    (select sale from _ids where label = lbl),
    case when tenant is null then '' else ', ' || tenant end)) $$;

-- ---------- One company: automatic ----------
select is(pg_temp.add('C', 'contacts'), '3', 'Casavera staff add a contact, in Casavera');
select is(pg_temp.add('C', 'organizations'), '3', 'and a client organisation');
select is(pg_temp.add('C', 'deals'), '3', 'and a deal');
select is(pg_temp.add('A', 'contacts'), '2', 'Abbadi staff add a contact, in Abbadi');
select is(pg_temp.add('A', 'organizations'), '2', 'and a client organisation');
select is(pg_temp.add('A', 'deals'), '2', 'and a deal');

-- ---------- Several companies: the choice is kept, never guessed ----------
select is(pg_temp.add('M', 'contacts', 3), '3', 'a person in two companies picks Casavera');
select is(pg_temp.add('M', 'deals', 1), '1', 'or Goldland');
select alike(pg_temp.add('M', 'contacts'), 'blocked: Choose which operating company%', 'without a choice the contact is refused with a clear reason');
select alike(pg_temp.add('M', 'organizations'), 'blocked: Choose which operating company%', 'and the organisation');
select alike(pg_temp.add('M', 'deals'), 'blocked: Choose which operating company%', 'and the deal');

-- ---------- Access is unchanged ----------
select alike(pg_temp.add('C', 'contacts', 1), 'blocked%row-level%', 'Casavera staff cannot add a contact to Goldland');
select alike(pg_temp.add('C', 'organizations', 1), 'blocked%row-level%', 'nor an organisation');
select alike(pg_temp.add('C', 'deals', 1), 'blocked%row-level%', 'nor a deal');
select alike(pg_temp.add('M', 'contacts', 2), 'blocked%row-level%', 'a person in two companies cannot use the third');
select alike(pg_temp.add('X', 'contacts'), 'blocked: You do not have permission%', 'a person with no company cannot add anything');
select throws_like('insert into public.contacts (first_name, last_name) values (''N'', ''R'')', 'Choose which operating company%', 'server code must say the company too');

-- ---------- Views ----------
select is(pg_temp.run('C', 'select string_agg(distinct tenant_id::text, '','') from public.contacts_summary'), '3', 'the contact view shows the company, and only their own');
select is(pg_temp.run('C', 'select string_agg(distinct tenant_id::text, '','') from public.companies_summary'), '3', 'so does the organisation view');
select is((select count(*) from pg_class where relname in ('contacts_summary', 'companies_summary') and 'security_invoker=on' = any (reloptions)), 2::bigint, 'both views still apply the caller''s access');

select * from finish();
ROLLBACK;
