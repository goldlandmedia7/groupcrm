-- Lead and project discussions in Messenger.
--
-- Every lead (deals) and every project can have one discussion: a Messenger
-- conversation linked to the record. It is created on first use from the lead
-- or project page, its members are the people who work on the record, and
-- anyone who can see the record may join it. Messages, read state, realtime
-- and notifications reuse the existing chat tables and triggers.
--
-- When a lead is converted to a project, its discussion becomes the project's
-- discussion, so the sales history stays with the delivery team.

-- Columns -------------------------------------------------------------------

alter table public.conversations
  add column if not exists discussion_deal_id bigint
    references public.deals(id) on delete set null,
  add column if not exists discussion_project_id bigint
    references public.projects(id) on delete set null;

comment on column public.conversations.discussion_deal_id is
  'Lead this conversation discusses (one discussion per lead).';
comment on column public.conversations.discussion_project_id is
  'Project this conversation discusses (one discussion per project).';

create unique index if not exists idx_conversations_discussion_deal
  on public.conversations (discussion_deal_id)
  where discussion_deal_id is not null;

create unique index if not exists idx_conversations_discussion_project
  on public.conversations (discussion_project_id)
  where discussion_project_id is not null;

alter table public.conversations
  drop constraint if exists conversations_type_check;
alter table public.conversations
  add constraint conversations_type_check
  check (type = any (array['dm', 'channel', 'project', 'issue', 'lead']));

-- Only the functions below (running as the database owner) may link a
-- conversation to a record or make a lead chat. A direct write from the app
-- could otherwise take over a record's discussion before its team opens it.
create or replace function public.crm_conversations_guard_discussion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.discussion_deal_id is not null or new.discussion_project_id is not null
       or new.type = 'lead' then
      raise exception 'Open a lead or project discussion from its page.'
        using errcode = '42501';
    end if;
  elsif new.discussion_deal_id is distinct from old.discussion_deal_id
     or new.discussion_project_id is distinct from old.discussion_project_id
     or (new.type is distinct from old.type
         and (old.type = 'lead' or new.type = 'lead'
              or old.discussion_deal_id is not null or old.discussion_project_id is not null)) then
    raise exception 'A discussion stays linked to its lead or project.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists crm_conversations_guard_discussion on public.conversations;
create trigger crm_conversations_guard_discussion
  before insert or update on public.conversations
  for each row execute function public.crm_conversations_guard_discussion();

-- Helpers -------------------------------------------------------------------

-- Adds people to a discussion, keeping only active, enabled members of the
-- conversation's company. Internal: called by the functions below only.
create or replace function public.crm_add_discussion_members(
  _conversation_id bigint,
  _user_ids uuid[]
)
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
      set left_at = null, joined_at = now()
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

-- People who work on a project: creator, engineer and team members.
create or replace function public.crm_project_discussion_people(_project_id bigint)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select public.crm_project_owner_ids(p.id, p.created_by, p.engineer_id)
  from public.projects p
  where p.id = _project_id;
$$;

revoke all on function public.crm_project_discussion_people(bigint)
  from public, anon, authenticated;

-- Open a discussion ----------------------------------------------------------

-- Returns the conversation id of the lead's or project's discussion, creating
-- it on first use, and makes the caller a member. The caller must be able to
-- see the record under the same rule its list uses (permission and record
-- scope), and must be allowed to send messages in its company.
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

-- Keep discussions in step with their records -------------------------------

-- A converted lead's discussion becomes the project's discussion.
create or replace function public.crm_projects_link_lead_discussion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  discussion_id bigint;
begin
  if new.deal_id is null then
    return new;
  end if;

  update public.conversations c
    set discussion_project_id = new.id,
        type = 'project',
        name = left('Project: ' || coalesce(nullif(btrim(new.name), ''), new.reference_no), 80),
        description = 'Discussion for project ' || coalesce(new.reference_no, ''),
        project_id = new.id::text,
        project_name = coalesce(new.reference_no, new.name)
  where c.discussion_deal_id = new.deal_id
    and c.discussion_project_id is null
  returning c.id into discussion_id;

  if discussion_id is not null then
    perform public.crm_add_discussion_members(
      discussion_id, public.crm_project_discussion_people(new.id));
  end if;
  return new;
end;
$$;

drop trigger if exists crm_projects_link_lead_discussion on public.projects;
create trigger crm_projects_link_lead_discussion
  after insert or update of deal_id on public.projects
  for each row execute function public.crm_projects_link_lead_discussion();

-- A new project engineer joins the project's discussion.
create or replace function public.crm_projects_discussion_engineer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.engineer_id is not null and new.engineer_id is distinct from old.engineer_id then
    perform public.crm_add_discussion_members(c.id, array[public.crm_sale_uid(new.engineer_id)])
    from public.conversations c
    where c.discussion_project_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists crm_projects_discussion_engineer on public.projects;
create trigger crm_projects_discussion_engineer
  after update of engineer_id on public.projects
  for each row execute function public.crm_projects_discussion_engineer();

-- A person added to the project team joins the project's discussion.
create or replace function public.crm_project_members_join_discussion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.project_id ~ '^\d+$' then
    perform public.crm_add_discussion_members(c.id, array[new.user_id])
    from public.conversations c
    where c.discussion_project_id = new.project_id::bigint;
  end if;
  return new;
end;
$$;

drop trigger if exists crm_project_members_join_discussion on public.project_members;
create trigger crm_project_members_join_discussion
  after insert on public.project_members
  for each row execute function public.crm_project_members_join_discussion();

-- A lead's new owner joins the lead's discussion.
create or replace function public.crm_deals_discussion_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sales_id is distinct from old.sales_id or new.owner_id is distinct from old.owner_id then
    perform public.crm_add_discussion_members(
      c.id, array[public.crm_sale_uid(new.sales_id), public.crm_sale_uid(new.owner_id)])
    from public.conversations c
    where c.discussion_deal_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists crm_deals_discussion_owner on public.deals;
create trigger crm_deals_discussion_owner
  after update of sales_id, owner_id on public.deals
  for each row execute function public.crm_deals_discussion_owner();

revoke all on function public.crm_projects_link_lead_discussion() from public, anon, authenticated;
revoke all on function public.crm_projects_discussion_engineer() from public, anon, authenticated;
revoke all on function public.crm_project_members_join_discussion() from public, anon, authenticated;
revoke all on function public.crm_deals_discussion_owner() from public, anon, authenticated;
