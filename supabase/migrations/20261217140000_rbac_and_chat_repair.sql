-- Repair role-based access and group chat.
--
-- 1. Tables whose access is enforced by restrictive crm_access_* policies had
--    either NO permissive policy for an operation (projects read/update/
--    delete, every leads operation: nobody could perform them) or a
--    permissive USING (true) policy (contacts, deals, tasks, ...). For each
--    such operation a permissive policy is created with the identical
--    crm_has_permission expression and the USING (true) policies are dropped.
--    Effective access becomes exactly "has the permission for the row's
--    tenant" everywhere, with no USING (true).
-- 2. Project creation requires projects.create or projects.manage (it also
--    accepted projects.list / projects.view).
-- 3. Conversations are created, and members added or removed, only through
--    SECURITY DEFINER functions that check the caller. A direct insert could
--    never read its row back (the creator becomes a participant in an AFTER
--    trigger) and conversation_participants had no write path at all.
-- 4. Message reactions go through a function: the sender-only update guard
--    made reacting to someone else's message impossible.
-- 5. Realtime publication gains the tables the app subscribes to.
-- 6. TRUNCATE (which ignores RLS) is revoked from API roles.

-- 1. Permission-mirrored permissive policies ---------------------------------

-- 2 first, so the mirror below copies the tightened expression.
do $$
begin
  if to_regclass('public.projects') is not null and exists (
    select 1 from pg_policy
    where polrelid = 'public.projects'::regclass and polname = 'crm_access_projects_insert'
  ) then
    drop policy crm_access_projects_insert on public.projects;
    create policy crm_access_projects_insert on public.projects
      as restrictive for insert to authenticated
      with check (
        public.crm_has_permission(auth.uid(), 'projects.create', tenant_id)
        or public.crm_has_permission(auth.uid(), 'projects.manage', tenant_id)
      );
  end if;
end
$$;

do $$
declare
  target record;
  restrictive_policy record;
  open_policy record;
  grant_name text;
begin
  for target in
    select t.table_name, c.code, c.command
    from unnest(array[
      'contacts', 'contact_notes', 'deal_notes', 'deals',
      'organizations', 'tasks', 'projects', 'leads'
    ]) as t(table_name)
    cross join (values ('r', 'select'), ('a', 'insert'), ('w', 'update'), ('d', 'delete'))
      as c(code, command)
    where to_regclass('public.' || t.table_name) is not null
  loop
    select p.polname,
           pg_get_expr(p.polqual, p.polrelid) as using_expr,
           pg_get_expr(p.polwithcheck, p.polrelid) as check_expr
      into restrictive_policy
    from pg_policy p
    where p.polrelid = ('public.' || target.table_name)::regclass
      and p.polname = 'crm_access_' || target.table_name || '_' || target.command
      and not p.polpermissive;

    -- Without a permission check for this operation there is nothing to
    -- mirror: leave the table's existing policies alone.
    continue when restrictive_policy.polname is null;

    grant_name := 'crm_grant_' || target.table_name || '_' || target.command;
    execute format('drop policy if exists %I on public.%I', grant_name, target.table_name);

    if target.command = 'select' or target.command = 'delete' then
      execute format(
        'create policy %I on public.%I for %s to authenticated using (%s)',
        grant_name, target.table_name, target.command, restrictive_policy.using_expr);
    elsif target.command = 'insert' then
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (%s)',
        grant_name, target.table_name, restrictive_policy.check_expr);
    else
      execute format(
        'create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
        grant_name, target.table_name, restrictive_policy.using_expr,
        coalesce(restrictive_policy.check_expr, restrictive_policy.using_expr));
    end if;

    for open_policy in
      select p.polname
      from pg_policy p
      where p.polrelid = ('public.' || target.table_name)::regclass
        and p.polpermissive
        and p.polcmd = target.code
        and (pg_get_expr(p.polqual, p.polrelid) = 'true'
             or pg_get_expr(p.polwithcheck, p.polrelid) = 'true')
    loop
      execute format('drop policy %I on public.%I', open_policy.polname, target.table_name);
    end loop;
  end loop;
end
$$;

-- 3. Conversations -------------------------------------------------------------

create or replace function public.crm_can_manage_conversation(_conversation_id bigint)
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  select auth.uid() is not null and (
    public.crm_is_admin()
    or exists (
      select 1
      from public.conversation_participants cp
      where cp.conversation_id = _conversation_id
        and cp.user_id = auth.uid()
        and cp.left_at is null
        and cp.participant_role in ('owner', 'admin')
    )
  );
$function$;

revoke all on function public.crm_can_manage_conversation(bigint) from public, anon;
grant execute on function public.crm_can_manage_conversation(bigint) to authenticated;

-- Owners/admins edit or delete a conversation; restrictive crm_access_*
-- policies still require the conversations.edit/delete permission.
drop policy if exists conversations_owner_update on public.conversations;
create policy conversations_owner_update on public.conversations
  for update to authenticated
  using (public.crm_can_manage_conversation(id))
  with check (public.crm_can_manage_conversation(id));

drop policy if exists conversations_owner_delete on public.conversations;
create policy conversations_owner_delete on public.conversations
  for delete to authenticated
  using (public.crm_can_manage_conversation(id));

-- Participants may edit/delete messages; the restrictive guards limit that to
-- the sender (or an administrator).
drop policy if exists messages_participant_update on public.messages;
create policy messages_participant_update on public.messages
  for update to authenticated
  using (public.crm_is_conversation_participant(conversation_id, auth.uid()))
  with check (public.crm_is_conversation_participant(conversation_id, auth.uid()));

drop policy if exists messages_participant_delete on public.messages;
create policy messages_participant_delete on public.messages
  for delete to authenticated
  using (public.crm_is_conversation_participant(conversation_id, auth.uid()));

-- Adds active, enabled members of the conversation's tenant and returns the
-- user ids that were added (or re-added after leaving); ineligible ids are
-- skipped. Caller must manage the conversation (owner/admin participant, CRM
-- administrator, or a participant holding conversations.manage). Direct
-- conversations are fixed to their two people. Replaces an earlier QA-only
-- version that returned a count and failed the whole batch on one bad id.
drop function if exists public.crm_add_conversation_participants(bigint, uuid[]);
create function public.crm_add_conversation_participants(
  _conversation_id bigint,
  _participant_ids uuid[]
)
returns uuid[]
language plpgsql
security definer
set search_path to ''
as $function$
declare
  conversation record;
  added uuid[];
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if _participant_ids is null or cardinality(_participant_ids) = 0
     or cardinality(_participant_ids) > 50 then
    raise exception 'Provide between 1 and 50 users.' using errcode = '22023';
  end if;

  select c.id, c.tenant_id, c.type, c.name
    into conversation
  from public.conversations c
  where c.id = _conversation_id;

  if conversation.id is null or not (
    public.crm_can_manage_conversation(_conversation_id)
    or (public.crm_is_conversation_participant(_conversation_id, auth.uid())
        and public.crm_has_permission(auth.uid(), 'conversations.manage', conversation.tenant_id))
  ) then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;

  if conversation.type = 'dm' then
    raise exception 'Members cannot be added to a direct conversation.' using errcode = '22023';
  end if;

  with eligible as (
    select distinct m.user_id
    from unnest(_participant_ids) as requested(user_id)
    join public.tenant_memberships m on m.user_id = requested.user_id
    join public.sales s on s.user_id = m.user_id
    where m.tenant_id = conversation.tenant_id
      and m.status = 'active'
      and coalesce(m.effective_from, now()) <= now()
      and (m.effective_to is null or m.effective_to > now())
      and coalesce(s.disabled, false) = false
  ),
  upserted as (
    insert into public.conversation_participants
      (conversation_id, tenant_id, user_id, participant_role)
    select _conversation_id, conversation.tenant_id, e.user_id, 'member'
    from eligible e
    on conflict (conversation_id, user_id) do update
      set left_at = null, joined_at = now(), participant_role = 'member'
      where public.conversation_participants.left_at is not null
    returning user_id
  )
  select coalesce(array_agg(user_id), '{}') into added from upserted;

  insert into public.user_notifications
    (tenant_id, user_id, conversation_id, notification_type, title, body, payload)
  select conversation.tenant_id, a.user_id, _conversation_id, 'conversation_added',
         coalesce(nullif(conversation.name, ''), 'Conversation'),
         'You were added to this conversation.',
         jsonb_build_object('added_by', auth.uid())
  from unnest(added) as a(user_id)
  where a.user_id <> auth.uid();

  return added;
end;
$function$;

revoke all on function public.crm_add_conversation_participants(bigint, uuid[]) from public, anon;
grant execute on function public.crm_add_conversation_participants(bigint, uuid[]) to authenticated;

-- A participant may leave; a conversation manager may remove a member. The
-- last owner cannot leave while others remain, so a conversation is never
-- left unmanaged.
create or replace function public.crm_remove_conversation_participant(
  _conversation_id bigint,
  _user_id uuid
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  target_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select cp.participant_role into target_role
  from public.conversation_participants cp
  where cp.conversation_id = _conversation_id
    and cp.user_id = _user_id
    and cp.left_at is null;

  if target_role is null
     or (_user_id <> auth.uid() and not public.crm_can_manage_conversation(_conversation_id)) then
    raise exception 'Participant not found.' using errcode = 'P0002';
  end if;

  if _user_id <> auth.uid() and target_role = 'owner' and not public.crm_is_admin() then
    raise exception 'The conversation owner cannot be removed.' using errcode = '42501';
  end if;

  if target_role = 'owner' and not exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = _conversation_id
      and cp.user_id <> _user_id
      and cp.left_at is null
      and cp.participant_role = 'owner'
  ) and exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = _conversation_id
      and cp.user_id <> _user_id
      and cp.left_at is null
  ) then
    raise exception 'Transfer ownership before leaving.' using errcode = '42501';
  end if;

  update public.conversation_participants
  set left_at = now()
  where conversation_id = _conversation_id
    and user_id = _user_id;
end;
$function$;

revoke all on function public.crm_remove_conversation_participant(bigint, uuid) from public, anon;
grant execute on function public.crm_remove_conversation_participant(bigint, uuid) to authenticated;

-- Creates a channel, project or direct conversation with the caller as owner
-- and the given participants, atomically. Replaces an earlier QA-only version
-- whose types (direct/group) violated conversations_type_check and which
-- dropped description and project. A direct conversation between the same two
-- people is reused instead of duplicated.
drop function if exists public.crm_create_conversation(bigint, text, text, uuid[]);
create function public.crm_create_conversation(
  _tenant_id bigint,
  _type text,
  _name text default null,
  _participant_ids uuid[] default '{}',
  _description text default null,
  _project_id text default null,
  _project_name text default null
)
returns bigint
language plpgsql
security definer
set search_path to ''
as $function$
declare
  actor uuid := auth.uid();
  new_id bigint;
  others uuid[];
  existing_id bigint;
  clean_name text := nullif(left(btrim(coalesce(_name, '')), 80), '');
begin
  if actor is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if _type not in ('channel', 'project', 'dm') then
    raise exception 'Unsupported conversation type.' using errcode = '22023';
  end if;

  if not (
    public.crm_has_permission(actor, 'conversations.create', _tenant_id)
    or (_type = 'dm' and public.crm_has_permission(actor, 'messages.create', _tenant_id))
  ) then
    raise exception 'You do not have permission to start conversations in this company.'
      using errcode = '42501';
  end if;

  others := array(
    select distinct x from unnest(coalesce(_participant_ids, '{}'::uuid[])) x
    where x is not null and x <> actor
  );

  if _type = 'dm' then
    if cardinality(others) <> 1 then
      raise exception 'A direct conversation needs exactly one other person.' using errcode = '22023';
    end if;
    select c.id into existing_id
    from public.conversations c
    where c.tenant_id = _tenant_id and c.type = 'dm'
      and (select count(*) from public.conversation_participants cp
           where cp.conversation_id = c.id and cp.left_at is null) = 2
      and exists (select 1 from public.conversation_participants cp
                  where cp.conversation_id = c.id and cp.user_id = actor and cp.left_at is null)
      and exists (select 1 from public.conversation_participants cp
                  where cp.conversation_id = c.id and cp.user_id = others[1] and cp.left_at is null)
    limit 1;
    if existing_id is not null then
      return existing_id;
    end if;
  elsif clean_name is null then
    raise exception 'A name is required.' using errcode = '22023';
  end if;

  if _type = 'project' and _project_id is null then
    raise exception 'A project conversation needs a project.' using errcode = '22023';
  end if;

  -- Every other participant must be an active, enabled member of the tenant.
  if exists (
    select 1 from unnest(others) o(user_id)
    where not exists (
      select 1
      from public.tenant_memberships m
      join public.sales s on s.user_id = m.user_id
      where m.user_id = o.user_id
        and m.tenant_id = _tenant_id
        and m.status = 'active'
        and coalesce(m.effective_from, now()) <= now()
        and (m.effective_to is null or m.effective_to > now())
        and coalesce(s.disabled, false) = false
    )
  ) then
    raise exception 'Every participant must be an active member of the selected company.'
      using errcode = '42501';
  end if;

  insert into public.conversations
    (tenant_id, type, name, description, project_id, project_name, operating_company)
  values (
    _tenant_id, _type, clean_name,
    nullif(left(btrim(coalesce(_description, '')), 500), ''),
    _project_id, _project_name,
    (select t.slug from public.tenants t where t.id = _tenant_id)
  )
  returning id into new_id;

  insert into public.conversation_participants
    (conversation_id, tenant_id, user_id, participant_role)
  values (new_id, _tenant_id, actor, 'owner')
  on conflict (conversation_id, user_id)
    do update set participant_role = 'owner', left_at = null;

  insert into public.conversation_participants
    (conversation_id, tenant_id, user_id, participant_role)
  select new_id, _tenant_id, o.user_id, 'member'
  from unnest(others) o(user_id)
  on conflict (conversation_id, user_id) do nothing;

  insert into public.user_notifications
    (tenant_id, user_id, conversation_id, notification_type, title, body, payload)
  select _tenant_id, o.user_id, new_id, 'conversation_added',
         coalesce(clean_name, 'Direct message'),
         'You were added to this conversation.',
         jsonb_build_object('added_by', actor)
  from unnest(others) o(user_id);

  return new_id;
end;
$function$;

revoke all on function public.crm_create_conversation(bigint, text, text, uuid[], text, text, text) from public, anon;
grant execute on function public.crm_create_conversation(bigint, text, text, uuid[], text, text, text) to authenticated;

-- Sending is limited to participants. The earlier QA-only version only checked
-- tenant membership, and as SECURITY DEFINER it bypassed the participant RLS
-- guard, so any company member could post into any conversation.
create or replace function public.crm_send_message(
  _conversation_id bigint,
  _body text,
  _sender_name text default null,
  _sender_role text default null,
  _attachments jsonb default '[]'::jsonb,
  _project_ref text default null,
  _project_id bigint default null
)
returns public.messages
language plpgsql
security definer
set search_path to ''
as $function$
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

  insert into public.messages (
    conversation_id, tenant_id, sender_id, sender_name, sender_role,
    body, attachments, project_ref, project_id, created_at
  ) values (
    _conversation_id, conversation_tenant_id, actor_id,
    nullif(left(trim(coalesce(_sender_name, '')), 120), ''),
    nullif(left(trim(coalesce(_sender_role, '')), 80), ''),
    nullif(left(trim(coalesce(_body, '')), 10000), ''),
    case when jsonb_typeof(_attachments) = 'array' then _attachments else '[]'::jsonb end,
    nullif(left(trim(coalesce(_project_ref, '')), 80), ''),
    _project_id,
    now()
  ) returning * into inserted_message;

  update public.conversations
  set last_message_id = inserted_message.id,
      last_message_at = inserted_message.created_at
  where id = _conversation_id;

  return inserted_message;
end;
$function$;

revoke all on function public.crm_send_message(bigint, text, text, text, jsonb, text, bigint) from public, anon;
grant execute on function public.crm_send_message(bigint, text, text, text, jsonb, text, bigint) to authenticated;

-- 4. Reactions -------------------------------------------------------------------

-- Toggles the caller's reaction atomically. reactions is an array of
-- {emoji, count, users[]} where users holds auth user ids.
create or replace function public.crm_toggle_message_reaction(
  _message_id bigint,
  _emoji text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  current_reactions jsonb;
  conversation_id bigint;
  me text := auth.uid()::text;
  result jsonb := '[]'::jsonb;
  item jsonb;
  users jsonb;
  found boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if _emoji is null or char_length(_emoji) not between 1 and 16 then
    raise exception 'Invalid reaction.' using errcode = '22023';
  end if;

  select m.conversation_id, coalesce(m.reactions, '[]'::jsonb)
    into conversation_id, current_reactions
  from public.messages m
  where m.id = _message_id
  for update;

  if conversation_id is null
     or not public.crm_is_conversation_participant(conversation_id, auth.uid()) then
    raise exception 'Message not found.' using errcode = 'P0002';
  end if;

  if jsonb_typeof(current_reactions) <> 'array' then
    current_reactions := '[]'::jsonb;
  end if;

  for item in select value from jsonb_array_elements(current_reactions)
  loop
    if item->>'emoji' = _emoji then
      found := true;
      users := coalesce(item->'users', '[]'::jsonb);
      if users ? me then
        users := users - me;
      else
        users := users || to_jsonb(me);
      end if;
      if jsonb_array_length(users) > 0 then
        result := result || jsonb_build_array(jsonb_build_object(
          'emoji', _emoji, 'count', jsonb_array_length(users), 'users', users));
      end if;
    else
      result := result || jsonb_build_array(item);
    end if;
  end loop;

  if not found then
    result := result || jsonb_build_array(jsonb_build_object(
      'emoji', _emoji, 'count', 1, 'users', jsonb_build_array(me)));
  end if;

  update public.messages set reactions = result where id = _message_id;
  return result;
end;
$function$;

revoke all on function public.crm_toggle_message_reaction(bigint, text) from public, anon;
grant execute on function public.crm_toggle_message_reaction(bigint, text) to authenticated;

-- 5. Realtime publication ----------------------------------------------------------

do $$
declare
  table_name text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach table_name in array array[
    'conversation_participants', 'user_notifications', 'meetings',
    'meeting_participants', 'leads', 'sales', 'tenant_memberships'
  ]
  loop
    if to_regclass('public.' || table_name) is not null and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end
$$;

-- 6. TRUNCATE bypasses RLS; the API never needs it. ---------------------------------

revoke truncate on all tables in schema public from anon, authenticated;
