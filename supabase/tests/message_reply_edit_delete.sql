-- Reply, edit and delete messages (migration 20261230100000).
-- Creates throwaway users and rolls everything back.
-- pgTAP output; runs under `supabase test db`.
BEGIN;

select * from no_plan();

create temp table _ids(label text primary key, uid uuid) on commit drop;
create temp table _n(label text primary key, id bigint) on commit drop;
grant all on _ids, _n to authenticated;

-- A and B share a chat; C is a colleague outside it. L has left the chat.
do $$
declare lbl text; u uuid; c1 bigint; c2 bigint;
begin
  foreach lbl in array array['A','B','C','L'] loop
    u := gen_random_uuid();
    insert into public.user_invitations(user_id) values (u);
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, is_sso_user, created_at, updated_at, email_confirmed_at)
    values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'msg-test-' || lower(lbl) || '@example.invalid',
            jsonb_build_object('first_name', lbl, 'last_name', 'Tester'), false, now(), now(), now());
    insert into _ids values (lbl, u);
  end loop;
  update public.sales s set status = 'active', disabled = false, administrator = false from _ids i where s.user_id = i.uid;
  insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
  select i.uid, 1, (select id from public.access_roles r where r.tenant_id is null and r.role_key = 'sales'),
         'active', true, now() - interval '10 days' from _ids i;
  insert into public.conversations (tenant_id, type, name) values (1, 'channel', 'Message test') returning id into c1;
  insert into public.conversations (tenant_id, type, name) values (1, 'channel', 'Message test other') returning id into c2;
  insert into _n values ('chat', c1), ('other', c2);
  insert into public.conversation_participants (tenant_id, conversation_id, user_id, left_at)
  select 1, c1, uid, case when label = 'L' then now() end from _ids where label <> 'C';
  insert into public.conversation_participants (tenant_id, conversation_id, user_id) select 1, c2, uid from _ids where label = 'A';
end $$;

create or replace function pg_temp.uid(lbl text) returns uuid language sql as $$ select uid from _ids where label = lbl $$;
create or replace function pg_temp.n(lbl text) returns bigint language sql as $$ select id from _n where label = lbl $$;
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
  return coalesce(outcome, 'ok');
end $$;
create or replace function pg_temp.send(lbl text, chat text, body text, reply bigint) returns text language sql as $$
  select pg_temp.run(lbl, format('select id from public.crm_send_message(_conversation_id => %s, _body => %L, _reply_to => %L)', pg_temp.n(chat), body, reply)) $$;

insert into _n values ('m1', pg_temp.send('A', 'chat', 'Concrete at 7', null)::bigint);
insert into _n values ('x', pg_temp.send('A', 'other', 'Elsewhere', null)::bigint);

-- ---------- Reply ----------
insert into _n values ('m2', pg_temp.send('B', 'chat', 'Understood', pg_temp.n('m1'))::bigint);
select is((select reply_to from public.messages where id = pg_temp.n('m2')), pg_temp.n('m1'), 'a reply points at its message');
select alike(pg_temp.send('A', 'chat', 'Hi', pg_temp.n('x')), '%no longer available%', 'a message of another chat cannot be quoted');
select alike(pg_temp.send('C', 'chat', 'Hi', pg_temp.n('m1')), 'blocked%', 'an outsider cannot reply');
select unalike(pg_temp.run('B', format('select id from public.crm_send_message(_conversation_id => %s, _body => %L, _sender_name => %L, _sender_role => %L, _attachments => %L::jsonb, _project_ref => null, _project_id => null)', pg_temp.n('chat'), 'Old app', 'B', 'Employee', '[]')), 'blocked%', 'the current website can still send');

-- ---------- Edit ----------
select unalike(pg_temp.run('A', format('select public.crm_edit_message(%s, %L)', pg_temp.n('m1'), 'Concrete at 8')), 'blocked%', 'the sender edits their message');
select is((select body || '/' || (edited_at is not null) from public.messages where id = pg_temp.n('m1')), 'Concrete at 8/true', 'the edit is saved and marked');
select is((select string_agg(distinct body, ',') from public.user_notifications where message_id = pg_temp.n('m1')), 'Concrete at 8', 'the alert shows the new text');
select alike(pg_temp.run('A', format('select public.crm_edit_message(%s, %L)', pg_temp.n('m1'), '  ')), '%delete it instead%', 'an edit cannot be empty');
select alike(pg_temp.run('B', format('select public.crm_edit_message(%s, %L)', pg_temp.n('m1'), 'Hacked')), '%only change your own%', 'nobody edits another person''s message');
select alike(pg_temp.run('C', format('select public.crm_edit_message(%s, %L)', pg_temp.n('m1'), 'Hacked')), '%not found%', 'an outsider learns nothing');
select alike(pg_temp.run('L', format('select public.crm_delete_message(%s)', pg_temp.n('m1'))), '%not found%', 'someone who left cannot act');
select alike(pg_temp.run('A', format('update public.messages set created_at = now() - interval ''1 day'' where id = %s returning id', pg_temp.n('m1'))), '%permission denied%', 'direct updates are closed');
select alike(pg_temp.run('A', format('delete from public.messages where id = %s returning id', pg_temp.n('m1'))), '%permission denied%', 'direct deletions are closed');

-- ---------- Reactions still work and are announced ----------
select unalike(pg_temp.run('B', format('select public.crm_toggle_message_reaction(%s, ''like'')', pg_temp.n('m1'))), 'blocked%', 'reactions still work');
select cmp_ok((select count(*)::int from realtime.messages where event = 'message.updated' and topic = 'conversation:' || pg_temp.n('chat')), '>=', 2, 'edits and reactions are announced live');
select is((select count(*)::int from realtime.messages where event = 'message.updated' and payload::text like '%Concrete%'), 0, 'the announcement carries no text');

-- ---------- Delete ----------
select alike(pg_temp.run('B', format('select public.crm_delete_message(%s)', pg_temp.n('m1'))), '%only change your own%', 'nobody deletes another person''s message');
select unalike(pg_temp.run('A', format('select public.crm_delete_message(%s)', pg_temp.n('m1'))), 'blocked%', 'the sender deletes their message');
select is((select coalesce(body, '-') || jsonb_array_length(attachments) || jsonb_array_length(reactions) || (deleted_at is not null) from public.messages where id = pg_temp.n('m1')), '-00true', 'its text, files and reactions are gone');
select is((select string_agg(distinct body, ',') from public.user_notifications where message_id = pg_temp.n('m1')), 'This message was deleted', 'the alert no longer shows the text');
select is((select reply_to from public.messages where id = pg_temp.n('m2')), pg_temp.n('m1'), 'the reply stays');
select alike(pg_temp.run('A', format('select public.crm_edit_message(%s, %L)', pg_temp.n('m1'), 'Back')), '%not found%', 'a deleted message cannot be brought back');
select alike(pg_temp.send('B', 'chat', 'Hi', pg_temp.n('m1')), '%no longer available%', 'a deleted message cannot be quoted');
select is((select string_agg(action, ',' order by action) from public.user_access_audit_events where actor_user_id = pg_temp.uid('A') and action like 'message.%'), 'message.deleted,message.edited', 'both are audited');
select is((select count(*)::int from public.user_access_audit_events where actor_user_id = pg_temp.uid('A') and details::text like '%Concrete%'), 0, 'the audit log holds no message text');
select is(has_function_privilege('anon', 'public.crm_edit_message(bigint, text)', 'EXECUTE')
  or has_function_privilege('anon', 'public.crm_send_message(bigint, text, text, text, jsonb, text, bigint, bigint)', 'EXECUTE')
  or has_function_privilege('authenticated', 'public.crm_own_message(bigint)', 'EXECUTE'), false, 'visitors have no access');

select * from finish();
ROLLBACK;
