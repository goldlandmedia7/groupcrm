-- Capture the realtime messaging objects that exist on QA but were never
-- committed to this repository, so a fresh environment (production) gets a
-- working chat. Every statement is idempotent: on QA, where the objects
-- already exist, this migration changes nothing.
--
-- Objects: conversation_participants, user_notifications, the participant
-- check, the creator/broadcast triggers, participant RLS on conversations and
-- messages, and the private Broadcast read policy on realtime.messages.

do $$
begin
  if to_regclass('public.conversations') is null
     or to_regclass('public.messages') is null then
    raise exception 'public.conversations and public.messages must exist before the messaging baseline.';
  end if;
end
$$;

-- Tables ---------------------------------------------------------------------

create table if not exists public.conversation_participants (
  conversation_id bigint not null references public.conversations(id) on delete cascade,
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  participant_role text not null default 'member'
    constraint conversation_participants_participant_role_check
    check (participant_role = any (array['owner'::text, 'admin'::text, 'member'::text])),
  joined_at timestamp with time zone not null default now(),
  left_at timestamp with time zone,
  created_at timestamp with time zone not null default now(),
  constraint conversation_participants_pkey primary key (conversation_id, user_id)
);

create index if not exists conversation_participants_user_active_idx
  on public.conversation_participants (user_id, tenant_id, conversation_id)
  where left_at is null;
create index if not exists conversation_participants_conversation_active_idx
  on public.conversation_participants (conversation_id, user_id)
  where left_at is null;

create table if not exists public.user_notifications (
  id uuid not null default gen_random_uuid() primary key,
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id bigint references public.conversations(id) on delete cascade,
  message_id bigint references public.messages(id) on delete cascade,
  notification_type text not null default 'message',
  title text not null,
  body text,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamp with time zone,
  created_at timestamp with time zone not null default now(),
  constraint user_notifications_message_id_user_id_key unique (message_id, user_id)
);

create index if not exists user_notifications_unread_idx
  on public.user_notifications (user_id, created_at desc)
  where read_at is null;

alter table public.conversation_participants enable row level security;
alter table public.user_notifications enable row level security;

-- Writes to these tables go through SECURITY DEFINER functions only.
grant select on table public.conversation_participants to authenticated;
grant select, update on table public.user_notifications to authenticated;

-- Functions ------------------------------------------------------------------

create or replace function public.crm_is_conversation_participant(
  _conversation_id bigint,
  _user_id uuid default auth.uid()
)
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  select _user_id is not null
    and _user_id = auth.uid()
    and exists (
      select 1
      from public.conversation_participants cp
      where cp.conversation_id = _conversation_id
        and cp.user_id = _user_id
        and cp.left_at is null
    );
$function$;

create or replace function public.crm_add_conversation_creator()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is not null then
    insert into public.conversation_participants
      (conversation_id, tenant_id, user_id, participant_role)
    values (new.id, new.tenant_id, auth.uid(), 'owner')
    on conflict (conversation_id, user_id) do nothing;
  end if;
  return new;
end;
$function$;

create or replace function public.crm_broadcast_message_insert()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  recipient record;
begin
  perform realtime.send(
    jsonb_build_object(
      'message', jsonb_build_object(
        'id', new.id,
        'conversation_id', new.conversation_id,
        'tenant_id', new.tenant_id,
        'sender_id', new.sender_id,
        'sender_name', new.sender_name,
        'sender_role', new.sender_role,
        'body', new.body,
        'content', new.content,
        'attachments', new.attachments,
        'project_ref', new.project_ref,
        'project_id', new.project_id,
        'created_at', new.created_at
      )
    ),
    'message.created',
    'conversation:' || new.conversation_id::text,
    true
  );

  for recipient in
    select cp.user_id
    from public.conversation_participants cp
    where cp.conversation_id = new.conversation_id
      and cp.left_at is null
      and cp.user_id <> new.sender_id
  loop
    insert into public.user_notifications
      (tenant_id, user_id, conversation_id, message_id, notification_type, title, body, payload)
    values (
      new.tenant_id, recipient.user_id, new.conversation_id, new.id,
      'message', coalesce(nullif(new.sender_name, ''), 'New message'),
      left(coalesce(new.body, 'Attachment'), 180),
      jsonb_build_object('sender_id', new.sender_id, 'message_id', new.id)
    )
    on conflict (message_id, user_id) do nothing;
  end loop;
  return new;
end;
$function$;

-- Triggers -------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'crm_conversation_add_creator'
      and tgrelid = 'public.conversations'::regclass
  ) then
    create trigger crm_conversation_add_creator
      after insert on public.conversations
      for each row execute function public.crm_add_conversation_creator();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'crm_broadcast_message_after_insert'
      and tgrelid = 'public.messages'::regclass
  ) then
    create trigger crm_broadcast_message_after_insert
      after insert on public.messages
      for each row execute function public.crm_broadcast_message_insert();
  end if;
end
$$;

-- Policies -------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_policy where polrelid = 'public.conversation_participants'::regclass and polname = 'conversation_participants_read_members') then
    create policy conversation_participants_read_members on public.conversation_participants
      for select to authenticated
      using (public.crm_is_conversation_participant(conversation_id, auth.uid()));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.user_notifications'::regclass and polname = 'user_notifications_read_self') then
    create policy user_notifications_read_self on public.user_notifications
      for select to authenticated
      using (user_id = (select auth.uid()));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.user_notifications'::regclass and polname = 'user_notifications_update_self') then
    create policy user_notifications_update_self on public.user_notifications
      for update to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.conversations'::regclass and polname = 'conversations_participant_read') then
    create policy conversations_participant_read on public.conversations
      for select to authenticated
      using (public.crm_is_conversation_participant(id, auth.uid()));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.messages'::regclass and polname = 'messages_participant_read') then
    create policy messages_participant_read on public.messages
      for select to authenticated
      using (public.crm_is_conversation_participant(conversation_id, auth.uid()));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.messages'::regclass and polname = 'messages_participant_insert_guard') then
    create policy messages_participant_insert_guard on public.messages
      as restrictive for insert to authenticated
      with check (
        sender_id = (select auth.uid())
        and public.crm_is_conversation_participant(conversation_id, auth.uid())
      );
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.messages'::regclass and polname = 'messages_participant_update_guard') then
    create policy messages_participant_update_guard on public.messages
      as restrictive for update to authenticated
      using (sender_id = (select auth.uid()) or public.crm_is_admin())
      with check (sender_id = (select auth.uid()) or public.crm_is_admin());
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.messages'::regclass and polname = 'messages_participant_delete_guard') then
    create policy messages_participant_delete_guard on public.messages
      as restrictive for delete to authenticated
      using (sender_id = (select auth.uid()) or public.crm_is_admin());
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'realtime.messages'::regclass and polname = 'crm_private_conversation_broadcast_read') then
    create policy crm_private_conversation_broadcast_read on realtime.messages
      for select to authenticated
      using (
        split_part(realtime.topic(), ':', 1) = 'conversation'
        and split_part(realtime.topic(), ':', 2) ~ '^[0-9]+$'
        and public.crm_is_conversation_participant(split_part(realtime.topic(), ':', 2)::bigint, auth.uid())
      );
  end if;
end
$$;
