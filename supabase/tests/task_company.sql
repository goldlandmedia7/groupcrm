-- Tasks take the company of their contact, deal or project (migration 20261230200000).
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid, sale bigint) on commit drop;
create temp table _rec(label text primary key, id bigint) on commit drop;
grant all on _ids, _rec to authenticated;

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
            'tasktenant-test-' || lower(lbl) || '@example.invalid',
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


-- Records of Casavera, owned by C.
with c as (insert into public.contacts (first_name, last_name, tenant_id, sales_id)
  select 'Tk', 'Contact', 3, sale from _ids where label = 'C' returning id) insert into _rec select 'contact', id from c;
with d as (insert into public.deals (name, stage, tenant_id, sales_id)
  select 'Tk deal', 'new', 3, sale from _ids where label = 'C' returning id) insert into _rec select 'deal', id from d;
with p as (insert into public.projects (name, tenant_id) values ('Tk project', 3) returning id) insert into _rec select 'project', id from p;

create or replace function pg_temp.id(lbl text) returns bigint language sql as $$ select id from _rec where label = lbl $$;
-- Adds a task about a record; the company is left out when null, as the contact form does.
create or replace function pg_temp.task(lbl text, about text, tenant bigint default null) returns text language sql as $$
  select pg_temp.run(lbl, format('insert into public.tasks (text, type, due_date, sales_id%s%s) values (''t'', ''none'', now(), %s%s%s) returning tenant_id',
    case when about is null then '' else ', ' || about || '_id' end,
    case when tenant is null then '' else ', tenant_id' end,
    (select sale from _ids where label = lbl),
    case when about is null then '' else ', ' || pg_temp.id(about) end,
    case when tenant is null then '' else ', ' || tenant end)) $$;

-- ---------- Adding ----------
select is(pg_temp.task('C', 'contact'), '3', 'Casavera staff add a task on their contact, in Casavera');
select is(pg_temp.task('C', 'deal'), '3', 'and on their deal');
select is(pg_temp.task('C', 'project'), '3', 'and on a project');
select is(pg_temp.task('M', 'project', 1), '3', 'the record decides, not the company that was sent');
select is(pg_temp.task('A', null), '2', 'a task about nothing goes to the only company of the person');
select is(pg_temp.task('M', null, 3), '3', 'a person in two companies picks one');
select alike(pg_temp.task('M', null), 'blocked: Choose which operating company%', 'and is asked when they did not');

-- ---------- Access ----------
select alike(pg_temp.task('A', 'contact'), 'blocked%row-level%', 'Abbadi staff cannot add a task to a Casavera contact');
select alike(pg_temp.task('A', 'contact', 2), 'blocked%row-level%', 'naming their own company does not get around it');
select alike(pg_temp.task('A', null, 3), 'blocked%row-level%', 'nor can they add a task to another company');
select alike(pg_temp.task('X', null), 'blocked: You do not have permission%', 'a person with no company cannot add tasks');
select is(pg_temp.run('C', format('select count(*) from public.tasks where contact_id = %s', pg_temp.id('contact'))), '1', 'Casavera staff see the task');
select is(pg_temp.run('A', format('select count(*) from public.tasks where contact_id = %s', pg_temp.id('contact'))), '0', 'Abbadi staff do not');
select is(pg_temp.run('C', format('update public.tasks set tenant_id = 1 where contact_id = %s returning tenant_id', pg_temp.id('contact'))), '3', 'a task cannot be moved to another company by hand');

-- ---------- Finishing a task still works ----------
select is(pg_temp.run('C', format('update public.tasks set done_date = now() where contact_id = %s returning status', pg_temp.id('contact'))), 'done', 'the task can be ticked off');

-- ---------- Moving the record ----------
insert into public.task_checklist_items (tenant_id, task_id, title)
select 3, id, 'Item' from public.tasks where contact_id = pg_temp.id('contact');
update public.contacts set tenant_id = 2 where id = pg_temp.id('contact');
update public.deals set tenant_id = 2 where id = pg_temp.id('deal');
select is((select tenant_id from public.tasks where contact_id = pg_temp.id('contact')), 2::bigint, 'tasks follow a contact to its new company');
select is((select tenant_id from public.tasks where deal_id = pg_temp.id('deal')), 2::bigint, 'and a deal');
select is((select string_agg(distinct a.tenant_id::text, ',') from public.task_activity a join public.tasks t on t.id = a.task_id where t.contact_id = pg_temp.id('contact')), '2', 'with their history');
select is((select string_agg(distinct a.tenant_id::text, ',') from public.task_checklist_items a join public.tasks t on t.id = a.task_id where t.contact_id = pg_temp.id('contact')), '2', 'and their checklist');

select * from finish();
ROLLBACK;
