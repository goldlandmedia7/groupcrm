-- Managing who is in a conversation.
--
-- Before this, only a CRM administrator or a conversation's owner/admin could
-- add or remove members. Lead and project discussions have no owner (they
-- belong to their record), so in practice nobody but an administrator could
-- manage them, and someone removed from a discussion could simply rejoin it.
--
-- Now:
-- * Members can be managed by: CRM administrators; the conversation's owners
--   and admins; members with `conversations.manage` in its company; and, for
--   a lead or project discussion, anyone who may edit that lead or project
--   (same permission and record scope as editing it). Adding and removing
--   follow the same rule.
-- * A person removed by someone else stays out of a discussion until a
--   manager adds them back; leaving by choice still allows rejoining.
-- * Renaming or deleting a conversation is unchanged (crm_can_manage_conversation).

-- Who removed a member, when it was not the member leaving.
alter table public.conversation_participants
  add column if not exists removed_by uuid references auth.users (id) on delete set null;

comment on column public.conversation_participants.removed_by is
  'Set when someone else removed this member; they cannot rejoin a record discussion on their own.';

-- Who may add or remove members -------------------------------------------
create or replace function public.crm_can_manage_conversation_members(_conversation_id bigint)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  conversation record;
  record_tenant bigint;
  owner_ids uuid[];
begin
  if actor is null then
    return false;
  end if;

  select c.id, c.tenant_id, c.discussion_deal_id, c.discussion_project_id
    into conversation
  from public.conversations c
  where c.id = _conversation_id;
  if conversation.id is null then
    return false;
  end if;

  if public.crm_can_manage_conversation(_conversation_id) then
    return true;
  end if;

  if public.crm_is_conversation_participant(_conversation_id, actor)
     and public.crm_has_permission(actor, 'conversations.manage', conversation.tenant_id) then
    return true;
  end if;

  if conversation.discussion_deal_id is not null then
    select d.tenant_id, array[public.crm_sale_uid(d.sales_id), public.crm_sale_uid(d.owner_id)]
      into record_tenant, owner_ids
    from public.deals d
    where d.id = conversation.discussion_deal_id;
    return record_tenant is not null and coalesce(public.crm_can_access_record(
      array['deals.edit', 'deals.manage'], record_tenant, owner_ids), false);
  end if;

  if conversation.discussion_project_id is not null then
    select p.tenant_id, public.crm_project_owner_ids(p.id, p.created_by, p.engineer_id)
      into record_tenant, owner_ids
    from public.projects p
    where p.id = conversation.discussion_project_id;
    return record_tenant is not null and coalesce(public.crm_can_access_record(
      array['projects.edit', 'projects.manage'], record_tenant, owner_ids), false);
  end if;

  return false;
end;
$$;

revoke all on function public.crm_can_manage_conversation_members(bigint) from public, anon;
grant execute on function public.crm_can_manage_conversation_members(bigint) to authenticated;

-- Add members (same as before, with the shared rule; re-adding clears a removal)
create or replace function public.crm_add_conversation_participants(_conversation_id bigint, _participant_ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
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

  if conversation.id is null
     or not public.crm_can_manage_conversation_members(_conversation_id) then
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
      set left_at = null, joined_at = now(), participant_role = 'member', removed_by = null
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
$$;

-- Remove a member, or leave (same rules as before, with the shared rule) ---
create or replace function public.crm_remove_conversation_participant(_conversation_id bigint, _user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
     or (_user_id <> auth.uid()
         and not public.crm_can_manage_conversation_members(_conversation_id)) then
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
  set left_at = now(),
      removed_by = case when _user_id <> auth.uid() then auth.uid() end
  where conversation_id = _conversation_id
    and user_id = _user_id;
end;
$$;

-- Automatic additions (record team changes) also clear a removal: someone who
-- becomes the engineer or joins the team belongs in the discussion again.
create or replace function public.crm_add_discussion_members(_conversation_id bigint, _user_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_tenant bigint;
  conversation_name text;
begin
  select c.tenant_id, c.name into conversation_tenant, conversation_name
  from public.conversations c where c.id = _conversation_id;
  if conversation_tenant is null then
    return;
  end if;

  with eligible as (
    select distinct m.user_id
    from unnest(array_remove(coalesce(_user_ids, '{}'::uuid[]), null)) as requested(user_id)
    join public.tenant_memberships m on m.user_id = requested.user_id
    join public.sales s on s.user_id = m.user_id
    where m.tenant_id = conversation_tenant
      and m.status = 'active'
      and coalesce(m.effective_from, now()) <= now()
      and (m.effective_to is null or m.effective_to > now())
      and coalesce(s.disabled, false) = false
  ),
  added as (
    insert into public.conversation_participants
      (conversation_id, tenant_id, user_id, participant_role)
    select _conversation_id, conversation_tenant, e.user_id, 'member'
    from eligible e
    on conflict (conversation_id, user_id) do update
      set left_at = null, joined_at = now(), removed_by = null
      where public.conversation_participants.left_at is not null
    returning user_id
  )
  insert into public.user_notifications
    (tenant_id, user_id, conversation_id, notification_type, title, body, payload)
  select conversation_tenant, a.user_id, _conversation_id, 'conversation_added',
         coalesce(conversation_name, 'Discussion'),
         'You were added to this discussion.',
         jsonb_build_object('added_by', auth.uid())
  from added a
  where a.user_id is distinct from auth.uid();
end;
$$;

revoke all on function public.crm_add_discussion_members(bigint, uuid[])
  from public, anon, authenticated;

-- Opening a discussion: unchanged, except that a removed member is told so
-- instead of being let back in.
create or replace function public.crm_open_record_discussion(
  _record_type text,
  _record_id bigint
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  record_tenant bigint;
  record_name text;
  record_ref text;
  owner_ids uuid[];
  is_visible boolean := false;
  discussion_id bigint;
  chat_name text;
begin
  if actor is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if _record_type = 'deal' then
    select d.tenant_id, d.name,
           array[public.crm_sale_uid(d.sales_id), public.crm_sale_uid(d.owner_id)]
      into record_tenant, record_name, owner_ids
    from public.deals d
    where d.id = _record_id;
    if record_tenant is not null then
      is_visible := public.crm_can_access_record(
        array['deals.list', 'deals.show', 'deals.view'], record_tenant, owner_ids);
    end if;
  elsif _record_type = 'project' then
    select p.tenant_id, p.name, p.reference_no,
           public.crm_project_owner_ids(p.id, p.created_by, p.engineer_id)
      into record_tenant, record_name, record_ref, owner_ids
    from public.projects p
    where p.id = _record_id;
    if record_tenant is not null then
      is_visible := public.crm_can_access_record(
        array['projects.list', 'projects.show', 'projects.view'], record_tenant, owner_ids);
    end if;
  else
    raise exception 'Unsupported record type.' using errcode = '22023';
  end if;

  -- Same answer for "missing" and "not yours", so ids cannot be probed.
  if not coalesce(is_visible, false) then
    raise exception 'Record not found.' using errcode = 'P0002';
  end if;

  if not public.crm_has_permission(actor, 'messages.create', record_tenant) then
    raise exception 'You do not have permission to send messages in this company.'
      using errcode = '42501';
  end if;

  if _record_type = 'deal' then
    select c.id into discussion_id
    from public.conversations c where c.discussion_deal_id = _record_id;
  else
    select c.id into discussion_id
    from public.conversations c where c.discussion_project_id = _record_id;
  end if;

  if discussion_id is null then
    chat_name := left(
      case when _record_type = 'deal'
        then 'Lead: ' || coalesce(nullif(btrim(record_name), ''), 'Untitled lead')
        else 'Project: ' || coalesce(nullif(btrim(record_name), ''), record_ref, 'Untitled project')
      end, 80);

    begin
      insert into public.conversations
        (tenant_id, type, name, description, project_id, project_name,
         operating_company, discussion_deal_id, discussion_project_id)
      values (
        record_tenant,
        case when _record_type = 'deal' then 'lead' else 'project' end,
        chat_name,
        case when _record_type = 'deal'
          then 'Discussion for this lead'
          else 'Discussion for project ' || coalesce(record_ref, '')
        end,
        case when _record_type = 'project' then _record_id::text end,
        case when _record_type = 'project' then coalesce(record_ref, record_name) end,
        (select t.slug from public.tenants t where t.id = record_tenant),
        case when _record_type = 'deal' then _record_id end,
        case when _record_type = 'project' then _record_id end
      )
      returning id into discussion_id;
    exception when unique_violation then
      -- Someone opened it at the same moment: use theirs.
      if _record_type = 'deal' then
        select c.id into discussion_id
        from public.conversations c where c.discussion_deal_id = _record_id;
      else
        select c.id into discussion_id
        from public.conversations c where c.discussion_project_id = _record_id;
      end if;
    end;

    -- The creator trigger made the opener an owner; a record's discussion
    -- belongs to the record, so nobody owns it (admins still manage it).
    update public.conversation_participants cp
      set participant_role = 'member'
    where cp.conversation_id = discussion_id
      and cp.user_id = actor
      and cp.participant_role = 'owner';

    perform public.crm_add_discussion_members(discussion_id, owner_ids);
  end if;

  -- Someone a manager removed stays out until a manager adds them back.
  if exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = discussion_id
      and cp.user_id = actor
      and cp.left_at is not null
      and cp.removed_by is not null
  ) then
    raise exception 'You were removed from this discussion. Ask someone who manages it to add you back.'
      using errcode = '42501';
  end if;

  -- The opener joins (or rejoins); people who can see a record may follow it.
  insert into public.conversation_participants
    (conversation_id, tenant_id, user_id, participant_role)
  values (discussion_id, record_tenant, actor, 'member')
  on conflict (conversation_id, user_id) do update
    set left_at = null, joined_at = now()
    where public.conversation_participants.left_at is not null;

  return discussion_id;
end;
$$;

revoke all on function public.crm_open_record_discussion(text, bigint) from public, anon;
grant execute on function public.crm_open_record_discussion(text, bigint) to authenticated;
