-- PostgreSQL evaluates INSERT WITH CHECK policies before BEFORE triggers.
-- The previous message tenant trigger therefore could not support clients
-- that correctly omitted tenant_id. Authorize against the conversation's
-- tenant directly, and derive tenant_id in a SECURITY DEFINER RPC.

drop policy if exists "Enable insert for admin or approved member" on public.messages;
drop policy if exists "Enable insert for conversation members or admin" on public.messages;
drop policy if exists crm_access_messages_insert on public.messages;

create policy crm_access_messages_insert
  on public.messages as restrictive
  for insert to authenticated
  with check (
    public.crm_has_permission(
      auth.uid(),
      'messages.create',
      (select conversation.tenant_id
       from public.conversations conversation
       where conversation.id = messages.conversation_id)
    )
  );

create policy messages_insert_authorized_tenant_member
  on public.messages
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.conversations conversation
      join public.tenant_memberships membership
        on membership.tenant_id = conversation.tenant_id
      where conversation.id = messages.conversation_id
        and membership.user_id = auth.uid()
        and membership.status = 'active'
        and coalesce(membership.effective_from, now()) <= now()
        and (membership.effective_to is null or membership.effective_to > now())
    )
    or public.crm_is_admin()
  );

create or replace function public.crm_send_message(
  _conversation_id bigint,
  _body text,
  _sender_name text default null,
  _sender_role text default null,
  _attachments jsonb default '[]'::jsonb,
  _project_ref text default null,
  _project_id bigint default null
) returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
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

  if conversation_tenant_id is null then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;

  if not (
    public.crm_is_admin()
    or public.crm_has_permission(actor_id, 'messages.create', conversation_tenant_id)
    or exists (
      select 1
      from public.tenant_memberships membership
      where membership.user_id = actor_id
        and membership.tenant_id = conversation_tenant_id
        and membership.status = 'active'
        and coalesce(membership.effective_from, now()) <= now()
        and (membership.effective_to is null or membership.effective_to > now())
    )
  ) then
    raise exception 'Active tenant membership and message permission required.'
      using errcode = '42501';
  end if;

  insert into public.messages (
    conversation_id, tenant_id, sender_id, sender_name, sender_role,
    body, attachments, project_ref, project_id, created_at
  ) values (
    _conversation_id, conversation_tenant_id, actor_id,
    nullif(left(trim(coalesce(_sender_name, '')), 120), ''),
    nullif(left(trim(coalesce(_sender_role, '')), 80), ''),
    nullif(trim(coalesce(_body, '')), ''),
    case when jsonb_typeof(_attachments) = 'array' then _attachments else '[]'::jsonb end,
    nullif(left(trim(coalesce(_project_ref, '')), 80), ''),
    _project_id,
    now()
  ) returning * into inserted_message;

  if inserted_message.body is null and inserted_message.attachments = '[]'::jsonb then
    raise exception 'Message text or attachment is required.' using errcode = '22023';
  end if;

  return inserted_message;
end;
$$;

revoke all on function public.crm_send_message(bigint, text, text, text, jsonb, text, bigint) from public, anon;
grant execute on function public.crm_send_message(bigint, text, text, text, jsonb, text, bigint) to authenticated;
