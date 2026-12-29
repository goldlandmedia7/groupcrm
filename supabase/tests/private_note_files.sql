-- Private note files (migration 20261230140000): who can open, add and delete.
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();
-- Lets the test reach the delete policy; the storage API sets this itself.
select set_config('storage.allow_delete_query', 'true', true);

create temp table _ids(label text primary key, uid uuid, sale bigint) on commit drop;
create temp table _n(label text primary key, id bigint) on commit drop;
grant all on _ids, _n to authenticated;

-- A owns the contact. M manages the company. C is a colleague who sees only their
-- own records. O works in another company. S is suspended.
do $$
declare lbl text; u uuid;
begin
  foreach lbl in array array['A','M','C','O','S'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'notefile-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u, (select id from public.sales where user_id = u));
  end loop;
  update public.sales s set status = case when i.label = 'S' then 'suspended' else 'active' end,
         disabled = (i.label = 'S'), administrator = false from _ids i where s.user_id = i.uid;
  insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
  select i.uid, case when i.label = 'O' then 2 else 1 end,
         (select id from public.access_roles r where r.tenant_id is null
           and r.role_key = case when i.label = 'M' then 'company_admin' else 'sales' end),
         'active', true, now() - interval '10 days' from _ids i;
end $$;
with c as (insert into public.contacts (first_name, last_name, tenant_id, sales_id)
  select 'File', 'Contact', 1, sale from _ids where label = 'A' returning id)
insert into _n select 'contact', id from c;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.run(lbl text, sql text) returns text language plpgsql as $$
declare outcome text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(lbl), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute sql into outcome;
  exception when others then outcome := 'blocked: ' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return coalesce(outcome, 'none');
end $$;
create or replace function pg_temp.put(lbl text, file text) returns text language sql as $$
  select pg_temp.run(lbl, format('insert into storage.objects (bucket_id, name, owner_id) values (''note-files'', %L, %L) returning ''saved''', file, pg_temp.uid(lbl))) $$;
create or replace function pg_temp.sees(lbl text, file text) returns text language sql as $$
  select pg_temp.run(lbl, format('select count(*) from storage.objects where bucket_id = ''note-files'' and name = %L', file)) $$;
create or replace function pg_temp.del(lbl text, file text) returns text language sql as $$
  select pg_temp.run(lbl, format('delete from storage.objects where bucket_id = ''note-files'' and name = %L returning ''deleted''', file)) $$;
create or replace function pg_temp.files(file text) returns text language sql as $$
  select format('array[%L::jsonb]', jsonb_build_object('title', 'f', 'src', file, 'path', file, 'bucket', 'note-files')) $$;
create or replace function pg_temp.note(lbl text, file text) returns text language sql as $$
  select pg_temp.run(lbl, format('insert into public.contact_notes (contact_id, tenant_id, sales_id, text, attachments) values (%s, 1, %s, ''n'', %s) returning id',
    (select id from _n where label = 'contact'), (select sale from _ids where label = lbl), pg_temp.files(file))) $$;

select is((select public from storage.buckets where id = 'note-files'), false, 'the note bucket is private');

-- ---------- Upload ----------
select is(pg_temp.put('A', '1/plan.pdf'), 'saved', 'someone who writes notes adds a file');
select alike(pg_temp.put('A', '2/plan.pdf'), 'blocked%', 'not into another company''s folder');
select alike(pg_temp.put('O', '1/o.pdf'), 'blocked%', 'another company cannot add here');
select alike(pg_temp.put('S', '1/s.pdf'), 'blocked%', 'a suspended person cannot add a file');
select alike(pg_temp.put('A', 'loose.pdf'), 'blocked%', 'a file outside a company folder is refused');

-- ---------- Before the note is saved ----------
select is(pg_temp.sees('A', '1/plan.pdf'), '1', 'the uploader sees a file not saved in a note yet');
select is(pg_temp.sees('M', '1/plan.pdf'), '0', 'nobody else does, not even a manager');

-- ---------- Attaching ----------
select alike(pg_temp.note('C', '1/plan.pdf'), 'blocked%uploaded%', 'someone else''s file cannot be attached');
select alike(pg_temp.note('A', '1/missing.pdf'), 'blocked%uploaded%', 'a file that does not exist cannot be attached');
select unalike(pg_temp.note('A', '1/plan.pdf'), 'blocked%', 'the uploader attaches it to a note');
insert into _n select 'note', id from public.contact_notes where public.crm_note_file_paths(attachments) @> array['1/plan.pdf'];

-- ---------- Open ----------
select is(pg_temp.sees('A', '1/plan.pdf'), '1', 'the author opens it');
select is(pg_temp.sees('M', '1/plan.pdf'), '1', 'a manager who can read the note opens it');
select is(pg_temp.sees('C', '1/plan.pdf'), pg_temp.run('C', format('select count(*) from public.contact_notes where id = %s', (select id from _n where label = 'note'))), 'a colleague opens it only if they can read the note');
select is(pg_temp.sees('C', '1/plan.pdf'), '0', 'and this colleague cannot');
select is(pg_temp.sees('O', '1/plan.pdf'), '0', 'another company cannot');
select is(pg_temp.sees('S', '1/plan.pdf'), '0', 'a suspended person cannot');

-- ---------- Editing the note ----------
select is(pg_temp.run('M', format('update public.contact_notes set text = ''m'', attachments = %s where id = %s returning ''saved''', pg_temp.files('1/plan.pdf'), (select id from _n where label = 'note'))), 'saved', 'a manager edits the note and keeps its file');

-- ---------- Delete ----------
select is(pg_temp.del('A', '1/plan.pdf'), 'none', 'a file in use cannot be deleted');
select is(pg_temp.run('A', format('update public.contact_notes set attachments = ''{}'' where id = %s returning ''saved''', (select id from _n where label = 'note'))), 'saved', 'the file is taken off the note');
select is(pg_temp.sees('M', '1/plan.pdf'), '0', 'then the manager no longer sees it');
select is(pg_temp.del('C', '1/plan.pdf'), 'none', 'a colleague cannot delete it');
select is(pg_temp.del('A', '1/plan.pdf'), 'deleted', 'the uploader can');

-- ---------- Deal notes and visitors ----------
select is((select count(*) from pg_trigger where tgname = 'crm_guard_note_files' and tgrelid in ('public.contact_notes'::regclass, 'public.deal_notes'::regclass)), 2::bigint, 'both kinds of note are guarded');
select is(has_function_privilege('anon', 'public.crm_note_file_notes(text)', 'EXECUTE'), false, 'visitors have no access');

select * from finish();
ROLLBACK;
