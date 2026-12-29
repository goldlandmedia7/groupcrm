-- Reply to, edit and delete chat messages.
--
-- * People change only their own messages, only while they belong to the
--   conversation and may send messages in its company.
-- * Every edit is marked (edited_at). A deleted message stays as a placeholder
--   without its text, files or reactions. The audit log records who and when,
--   never the text: private chats are not monitored.
-- * Direct updates and deletions are closed, because they left no trace and
--   could rewrite the time, sender or reactions of a message.
-- * Edits, deletions and reactions now reach open chats live, like new messages.

alter table public.messages
  add column if not exists reply_to bigint references public.messages(id) on delete set null,
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz;
create index if not exists messages_reply_to_idx on public.messages (reply_to) where reply_to is not null;

revoke update, delete on public.messages from anon, authenticated;

-- Same function with _reply_to added; dropped first so only one version exists.
drop function if exists public.crm_send_message(bigint, text, text, text, jsonb, text, bigint);
create or replace function public.crm_send_message(
  _conversation_id bigint, _body text, _sender_name text default null, _sender_role text default null,
  _attachments jsonb default '[]'::jsonb, _project_ref text default null, _project_id bigint default null,
  _reply_to bigint default null)
returns public.messages language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  conversation_tenant_id bigint;
  inserted_message public.messages;
begin
  if actor_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select conversation.tenant_id
    into conversation_tenant_id
  from public.conversations conversation
  where conversation.id = _conversation_id;

  if conversation_tenant_id is null
     or not public.crm_is_conversation_participant(_conversation_id, actor_id) then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;

  if not public.crm_has_permission(actor_id, 'messages.create', conversation_tenant_id) then
    raise exception 'You do not have permission to send messages in this company.'
      using errcode = '42501';
  end if;

  if nullif(trim(coalesce(_body, '')), '') is null
     and not (jsonb_typeof(_attachments) = 'array' and jsonb_array_length(_attachments) > 0) then
    raise exception 'Message text or attachment is required.' using errcode = '22023';
  end if;

  if _reply_to is not null and not exists (
    select 1 from public.messages m
    where m.id = _reply_to and m.conversation_id = _conversation_id and m.deleted_at is null) then
    raise exception 'The message you are replying to is no longer available.' using errcode = '22023';
  end if;

  insert into public.messages (
    conversation_id, tenant_id, sender_id, sender_name, sender_role,
    body, attachments, project_ref, project_id, reply_to, created_at
  ) values (
    _conversation_id, conversation_tenant_id, actor_id,
    nullif(left(trim(coalesce(_sender_name, '')), 120), ''),
    nullif(left(trim(coalesce(_sender_role, '')), 80), ''),
    nullif(left(trim(coalesce(_body, '')), 10000), ''),
    case when jsonb_typeof(_attachments) = 'array' then _attachments else '[]'::jsonb end,
    nullif(left(trim(coalesce(_project_ref, '')), 80), ''),
    _project_id,
    _reply_to,
    now()
  ) returning * into inserted_message;

  update public.conversations
  set last_message_id = inserted_message.id,
      last_message_at = inserted_message.created_at
  where id = _conversation_id;

  return inserted_message;
end;
$$;

-- The caller's own, not deleted message, locked for a change.
create or replace function public.crm_own_message(_message_id bigint)
returns public.messages language plpgsql security definer set search_path = '' as $$
declare
  m public.messages;
begin
  select * into m from public.messages where id = _message_id for update;
  if auth.uid() is null or m.id is null or m.deleted_at is not null
     or not public.crm_is_conversation_participant(m.conversation_id, auth.uid()) then
    raise exception 'Message not found.' using errcode = 'P0002';
  end if;
  if m.sender_id is distinct from auth.uid()
     or not coalesce(public.crm_has_permission(auth.uid(), 'messages.create', m.tenant_id), false) then
    raise exception 'You can only change your own messages.' using errcode = '42501';
  end if;
  return m;
end;
$$;

create or replace function public.crm_edit_message(_message_id bigint, _body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.messages := public.crm_own_message(_message_id);
  new_body text := left(trim(coalesce(_body, '')), 10000);
begin
  if new_body = '' then
    raise exception 'Write a message, or delete it instead.' using errcode = '22023';
  end if;
  if new_body = m.body then
    return;
  end if;
  update public.messages set body = new_body, edited_at = now() where id = m.id;
  update public.user_notifications set body = left(new_body, 180)
   where message_id = m.id and notification_type = 'message';
  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (auth.uid(), auth.uid(), m.tenant_id, 'message.edited',
          jsonb_build_object('message_id', m.id, 'conversation_id', m.conversation_id));
end;
$$;

create or replace function public.crm_delete_message(_message_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.messages := public.crm_own_message(_message_id);
begin
  update public.messages
     set deleted_at = now(), body = null, content = null, attachments = '[]'::jsonb, reactions = '[]'::jsonb,
         project_ref = null, project_id = null
   where id = m.id;
  update public.user_notifications set body = 'This message was deleted'
   where message_id = m.id and notification_type = 'message';
  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (auth.uid(), auth.uid(), m.tenant_id, 'message.deleted',
          jsonb_build_object('message_id', m.id, 'conversation_id', m.conversation_id));
end;
$$;

-- Tells open chats to load the change; carries no message text.
create or replace function public.crm_broadcast_message_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(
    jsonb_build_object('message_id', new.id), 'message.updated',
    'conversation:' || new.conversation_id::text, true);
  return new;
end;
$$;
drop trigger if exists crm_broadcast_message_after_update on public.messages;
create trigger crm_broadcast_message_after_update
  after update of body, attachments, reactions, deleted_at on public.messages
  for each row when (old.* is distinct from new.*)
  execute function public.crm_broadcast_message_update();

revoke all on function public.crm_own_message(bigint) from public, anon, authenticated;
revoke all on function public.crm_broadcast_message_update() from public, anon, authenticated;
revoke all on function public.crm_send_message(bigint, text, text, text, jsonb, text, bigint, bigint) from public, anon;
revoke all on function public.crm_edit_message(bigint, text) from public, anon;
revoke all on function public.crm_delete_message(bigint) from public, anon;
grant execute on function public.crm_send_message(bigint, text, text, text, jsonb, text, bigint, bigint) to authenticated, service_role;
grant execute on function public.crm_edit_message(bigint, text) to authenticated;
grant execute on function public.crm_delete_message(bigint) to authenticated;
notify pgrst, 'reload schema';
