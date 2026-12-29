-- Private chat files (migration 20261230120000): who can open, add and delete.
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();
-- Lets the test reach the delete policy; the storage API sets this itself.
select set_config('storage.allow_delete_query', 'true', true);

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _n(label text primary key, id bigint) on commit drop;
grant all on _ids, _n to authenticated;

-- A and B share a chat. C is a colleague outside it, L has left it, S is suspended.
do $$
declare lbl text; u uuid; c1 bigint;
begin
  foreach lbl in array array['A','B','C','L','S'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'chatfile-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
  update public.sales s set status = case when i.label = 'S' then 'suspended' else 'active' end,
         disabled = (i.label = 'S'), administrator = false from _ids i where s.user_id = i.uid;
  insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
  select i.uid, 1, (select id from public.access_roles r where r.tenant_id is null and r.role_key = 'sales'),
         'active', true, now() - interval '10 days' from _ids i;
  insert into public.conversations (tenant_id, type, name) values (1, 'channel', 'File test') returning id into c1;
  insert into _n values ('chat', c1);
  insert into public.conversation_participants (tenant_id, conversation_id, user_id, left_at)
  select 1, c1, uid, case when label = 'L' then now() end from _ids where label <> 'C';
end $$;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.path(tenant text, file text) returns text language sql as $$
  select tenant || '/' || (select id from _n where label = 'chat') || '/' || file $$;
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
create or replace function pg_temp.put(lbl text, bucket text, file text) returns text language sql as $$
  select pg_temp.run(lbl, format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, %L) returning ''saved''', bucket, file, pg_temp.uid(lbl))) $$;
create or replace function pg_temp.sees(lbl text, file text) returns text language sql as $$
  select pg_temp.run(lbl, format('select count(*) from storage.objects where name = %L', file)) $$;
create or replace function pg_temp.del(lbl text, file text) returns text language sql as $$
  select pg_temp.run(lbl, format('delete from storage.objects where name = %L returning ''deleted''', file)) $$;

select is((select public from storage.buckets where id = 'chat-files'), false, 'the chat bucket is private');

-- ---------- Upload ----------
select is(pg_temp.put('A', 'chat-files', pg_temp.path('1', 'plan.pdf')), 'saved', 'a member adds a file');
select alike(pg_temp.put('C', 'chat-files', pg_temp.path('1', 'c.pdf')), 'blocked%', 'an outsider cannot add a file');
select alike(pg_temp.put('L', 'chat-files', pg_temp.path('1', 'l.pdf')), 'blocked%', 'someone who left cannot add a file');
select alike(pg_temp.put('S', 'chat-files', pg_temp.path('1', 's.pdf')), 'blocked%', 'a suspended person cannot add a file');
select alike(pg_temp.put('A', 'chat-files', pg_temp.path('2', 'x.pdf')), 'blocked%', 'the company in the path must be the chat''s');
select alike(pg_temp.put('A', 'chat-files', 'loose.pdf'), 'blocked%', 'a file outside a chat is refused');
select alike(pg_temp.put('A', 'chat-files', '1/99999999999999999999999/x.pdf'), 'blocked%row-level%', 'a nonsense chat number is refused cleanly');

-- ---------- Open ----------
select is(pg_temp.sees('A', pg_temp.path('1', 'plan.pdf')), '1', 'the sender opens it');
select is(pg_temp.sees('B', pg_temp.path('1', 'plan.pdf')), '1', 'another member opens it');
select is(pg_temp.sees('C', pg_temp.path('1', 'plan.pdf')), '0', 'an outsider cannot');
select is(pg_temp.sees('L', pg_temp.path('1', 'plan.pdf')), '0', 'someone who left cannot');
select is(pg_temp.sees('S', pg_temp.path('1', 'plan.pdf')), '0', 'a suspended person cannot');

-- ---------- Delete ----------
insert into _n values ('m', pg_temp.run('A', format('select id from public.crm_send_message(_conversation_id => %s, _body => null, _attachments => %L::jsonb)',
  (select id from _n where label = 'chat'), jsonb_build_array(jsonb_build_object('file_name', 'plan.pdf', 'file_path', pg_temp.path('1', 'plan.pdf')))))::bigint);
select is(pg_temp.del('A', pg_temp.path('1', 'plan.pdf')), 'none', 'a file in use cannot be deleted');
select unalike(pg_temp.run('A', format('select public.crm_delete_message(%s)', (select id from _n where label = 'm'))), 'blocked%', 'the message is deleted');
select is(pg_temp.del('B', pg_temp.path('1', 'plan.pdf')), 'none', 'another member cannot delete the file');
select is(pg_temp.del('A', pg_temp.path('1', 'plan.pdf')), 'deleted', 'then the sender can delete its file');

-- ---------- Notes keep working, without deleting others' files ----------
select is(pg_temp.put('A', 'attachments', '1/note-test.pdf'), 'saved', 'note files can still be added');
select is(pg_temp.sees('B', '1/note-test.pdf'), '1', 'note files can still be read');
select is(pg_temp.del('B', '1/note-test.pdf'), 'none', 'nobody deletes another person''s note file');
select is(pg_temp.del('A', '1/note-test.pdf'), 'deleted', 'the owner can delete their own');
select is(has_function_privilege('anon', 'public.crm_chat_file_allowed(text, text[])', 'EXECUTE'), false, 'visitors have no access');

select * from finish();
ROLLBACK;
