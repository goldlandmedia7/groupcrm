-- Direct messages.
--
-- 1. Starting a direct message failed for everyone: crm_create_conversation
--    inserted name = null and conversations.name is NOT NULL. A DM now stores
--    the neutral name 'Direct message'; the app titles it with the other
--    person's name.
-- 2. Messaging the same person again reopens the earlier conversation (and
--    its history), also after one of the two left it. Two people starting a
--    DM with each other at the same moment get one conversation, not two.
-- 3. No "added to conversation" notification for a DM: the first message
--    notifies the other person.
-- 4. Either person may leave a DM (the creator was blocked by "Transfer
--    ownership before leaving"), and nobody can remove the other person.
--
-- Both functions are the live QA definitions with only these changes.

create or replace function public.crm_create_conversation(
  _tenant_id bigint,
  _type text,
  _name text default null,
  _participant_ids uuid[] default '{}'::uuid[],
  _description text default null,
  _project_id text default null,
  _project_name text default null)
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
    clean_name := 'Direct message';
    -- One DM per pair and company, also under concurrent starts.
    perform pg_advisory_xact_lock(hashtextextended(
      'crm-dm:' || _tenant_id || ':' || least(actor, others[1])::text
        || ':' || greatest(actor, others[1])::text, 0));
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

  if _type = 'dm' then
    -- The latest DM of exactly these two people, even if one of them left.
    select c.id into existing_id
    from public.conversations c
    where c.tenant_id = _tenant_id and c.type = 'dm'
      and exists (select 1 from public.conversation_participants cp
                  where cp.conversation_id = c.id and cp.user_id = actor)
      and exists (select 1 from public.conversation_participants cp
                  where cp.conversation_id = c.id and cp.user_id = others[1])
      and not exists (select 1 from public.conversation_participants cp
                      where cp.conversation_id = c.id
                        and cp.user_id not in (actor, others[1]))
    order by c.id desc
    limit 1;
    if existing_id is not null then
      update public.conversation_participants
      set left_at = null, removed_by = null
      where conversation_id = existing_id
        and user_id in (actor, others[1])
        and left_at is not null;
      return existing_id;
    end if;
  end if;

  insert into public.conversations
    (tenant_id, type, name, description, project_id, project_name, operating_company)
  values (
    _tenant_id, _type, clean_name,
    case when _type = 'dm' then null
         else nullif(left(btrim(coalesce(_description, '')), 500), '') end,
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

  if _type <> 'dm' then
    insert into public.user_notifications
      (tenant_id, user_id, conversation_id, notification_type, title, body, payload)
    select _tenant_id, o.user_id, new_id, 'conversation_added',
           clean_name,
           'You were added to this conversation.',
           jsonb_build_object('added_by', actor)
    from unnest(others) o(user_id);
  end if;

  return new_id;
end;
$function$;

create or replace function public.crm_remove_conversation_participant(
  _conversation_id bigint, _user_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  target_role text;
  is_dm boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select cp.participant_role into target_role
  from public.conversation_participants cp
  where cp.conversation_id = _conversation_id
    and cp.user_id = _user_id
    and cp.left_at is null;

  select c.type = 'dm' into is_dm
  from public.conversations c where c.id = _conversation_id;

  if target_role is null
     or (_user_id <> auth.uid()
         and not public.crm_can_manage_conversation_members(_conversation_id)) then
    raise exception 'Participant not found.' using errcode = 'P0002';
  end if;

  if coalesce(is_dm, false) and _user_id <> auth.uid() then
    raise exception 'Nobody can be removed from a direct message.' using errcode = '42501';
  end if;

  if _user_id <> auth.uid() and target_role = 'owner' and not public.crm_is_admin() then
    raise exception 'The conversation owner cannot be removed.' using errcode = '42501';
  end if;

  if not coalesce(is_dm, false) and target_role = 'owner' and not exists (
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
$function$;

-- Grants are kept by create or replace; restated so this file stands alone.
revoke all on function public.crm_create_conversation(bigint, text, text, uuid[], text, text, text) from public, anon;
grant execute on function public.crm_create_conversation(bigint, text, text, uuid[], text, text, text) to authenticated;
revoke all on function public.crm_remove_conversation_participant(bigint, uuid) from public, anon;
grant execute on function public.crm_remove_conversation_participant(bigint, uuid) to authenticated;
