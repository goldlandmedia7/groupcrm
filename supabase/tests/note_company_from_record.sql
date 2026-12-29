-- Notes take the company of their contact or deal (migration 20261230160000).
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid, sale bigint) on commit drop;
create temp table _n(label text primary key, id bigint) on commit drop;
grant all on _ids, _n to authenticated;

-- G sells for Goldland (1). C sells for Casavera (3) and owns the records below.
do $$
declare lbl text; u uuid; owner_sale bigint;
begin
  foreach lbl in array array['G','C'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'notetenant-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u, (select id from public.sales where user_id = u));
  end loop;
  update public.sales s set status = 'active', disabled = false, administrator = false from _ids i where s.user_id = i.uid;
  insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
  select i.uid, case when i.label = 'C' then 3 else 1 end,
         (select r.id from public.access_roles r where r.tenant_id is null and r.role_key = 'sales'),
         'active', true, now() - interval '10 days' from _ids i;
  select sale into owner_sale from _ids where label = 'C';
  with c as (insert into public.contacts (first_name, last_name, tenant_id, sales_id) values ('Cv', 'Contact', 3, owner_sale) returning id)
  insert into _n select 'contact', id from c;
  with d as (insert into public.deals (name, stage, tenant_id, sales_id) values ('Cv deal', 'new', 3, owner_sale) returning id)
  insert into _n select 'deal', id from d;
end $$;

create or replace function pg_temp.id(lbl text) returns bigint language sql as $$ select id from _n where label = lbl $$;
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
-- The same fields the app sends: no company.
create or replace function pg_temp.note(lbl text, kind text) returns text language sql as $$
  select pg_temp.run(lbl, format('insert into public.%1$s_notes (%1$s_id, sales_id, text) values (%2$s, %3$s, ''n'') returning tenant_id',
    kind, pg_temp.id(kind), (select sale from _ids where label = lbl))) $$;

-- ---------- Adding ----------
select is(pg_temp.note('C', 'contact'), '3', 'Casavera staff save a note on their contact, in Casavera');
select is(pg_temp.note('C', 'deal'), '3', 'and on their deal');
select alike(pg_temp.note('G', 'contact'), 'blocked%row-level%', 'Goldland staff cannot add a note to a Casavera contact');
select alike(pg_temp.note('G', 'deal'), 'blocked%row-level%', 'nor to a Casavera deal');
select alike(pg_temp.run('G', format('insert into public.contact_notes (contact_id, tenant_id, text) values (%s, 1, ''n'') returning id', pg_temp.id('contact'))), 'blocked%row-level%', 'naming their own company does not get around it');

-- ---------- Reading and changing ----------
select is(pg_temp.run('C', format('select count(*) from public.contact_notes where contact_id = %s', pg_temp.id('contact'))), '1', 'Casavera staff read the note');
select is(pg_temp.run('G', format('select count(*) from public.contact_notes where contact_id = %s', pg_temp.id('contact'))), '0', 'Goldland staff do not');
select is(pg_temp.run('C', format('update public.contact_notes set tenant_id = 1 where contact_id = %s returning tenant_id', pg_temp.id('contact'))), '3', 'a note cannot be moved to another company by hand');

-- ---------- Moving the record ----------
update public.contacts set tenant_id = 1 where id = pg_temp.id('contact');
update public.deals set tenant_id = 1 where id = pg_temp.id('deal');
select is((select tenant_id from public.contact_notes where contact_id = pg_temp.id('contact')), 1::bigint, 'notes follow a contact to its new company');
select is((select tenant_id from public.deal_notes where deal_id = pg_temp.id('deal')), 1::bigint, 'and a deal');
select is(pg_temp.run('C', format('select count(*) from public.contact_notes where contact_id = %s', pg_temp.id('contact'))), '0', 'the old company no longer reads them');

select * from finish();
ROLLBACK;
