-- Direct calls: ring one colleague, who answers or declines.
--
-- * Starting a call needs the new "calls.create" permission; its scope decides
--   whom you may ring (company by default, group for Super Admin, narrower if
--   an admin sets team or department). Every role except Viewer gets it by
--   default; it is managed like any other permission in Users & access.
-- * Anyone active can receive a call, in a company they share with the caller.
-- * The call is a LiveKit meeting of kind "call" with guests closed. Accepting
--   admits the callee to it, so the existing token function lets them in.
-- * A ring lasts 45 seconds, then the call is "missed" and the callee is told.
-- * Only the two people on a call can see it. Nothing is recorded and no
--   online status is tracked.

-- ---------------------------------------------------------------------------
-- Permission
-- ---------------------------------------------------------------------------

insert into public.access_permissions (permission_key, module, action, description)
values ('calls.create', 'calls', 'create', 'Start direct calls to colleagues'),
       ('calls.list', 'calls', 'list', 'See your own call history')
on conflict (permission_key) do nothing;

insert into public.access_role_permissions (role_id, permission_key, allowed, data_scope)
select r.id, k.key, true, case when r.role_key = 'super_admin' then 'group' else 'tenant' end
from public.access_roles r
cross join (values ('calls.create'), ('calls.list')) as k(key)
where r.tenant_id is null
  and r.role_key <> 'viewer'
on conflict (role_id, permission_key) do nothing;

-- ---------------------------------------------------------------------------
-- Calls
-- ---------------------------------------------------------------------------

create table if not exists public.direct_calls (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id),
  caller_id uuid not null references auth.users(id) on delete cascade,
  callee_id uuid not null references auth.users(id) on delete cascade,
  meeting_id bigint references public.meetings(id) on delete set null,
  mode text not null check (mode in ('audio', 'video')),
  status text not null default 'ringing'
    check (status in ('ringing', 'accepted', 'declined', 'missed', 'cancelled', 'ended')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  check (caller_id <> callee_id)
);

create index if not exists direct_calls_callee_status_idx on public.direct_calls (callee_id, status);
create index if not exists direct_calls_caller_created_idx on public.direct_calls (caller_id, created_at desc);

alter table public.direct_calls enable row level security;
revoke all on public.direct_calls from public, anon, authenticated;
grant select on public.direct_calls to authenticated;
grant all on public.direct_calls to service_role;

drop policy if exists direct_calls_parties_read on public.direct_calls;
create policy direct_calls_parties_read on public.direct_calls
  for select to authenticated
  using (caller_id = (select auth.uid()) or callee_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_calls') then
    execute 'alter publication supabase_realtime add table public.direct_calls';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Who may ring whom
-- ---------------------------------------------------------------------------

-- Whether the signed-in caller may ring `_callee` in `_tenant_id`. Internal.
create or replace function public.crm_call_target_ok(_callee uuid, _tenant_id bigint)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  scope text;
  members uuid[];
begin
  if caller is null or _callee is null or _callee = caller or _tenant_id is null then
    return false;
  end if;
  if not public.crm_has_permission(caller, 'calls.create', _tenant_id) then
    return false;
  end if;
  scope := public.crm_permission_scope(caller, 'calls.create', _tenant_id);
  if scope is null then
    return false;
  end if;
  if not exists (
    select 1 from public.sales s
    where s.user_id = _callee and not coalesce(s.disabled, false)
      and coalesce(s.status, 'active') = 'active' and s.deleted_at is null
  ) or not exists (
    select 1 from public.tenant_memberships m
    where m.user_id = _callee and m.tenant_id = _tenant_id and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
  ) then
    return false;
  end if;
  members := public.crm_scope_user_ids(caller, _tenant_id, scope);
  return members is null or _callee = any(members);
end;
$$;

revoke all on function public.crm_call_target_ok(uuid, bigint) from public, anon, authenticated;

-- People the caller may ring, each with the company the call would use.
create or replace function public.crm_callable_people()
returns table (user_id uuid, first_name text, last_name text, email text,
               role_label text, tenant_id bigint, tenant_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Sign in to make calls' using errcode = '42501';
  end if;
  return query
    select distinct on (m.user_id)
           m.user_id, s.first_name, s.last_name, s.email::text, r.label, m.tenant_id, t.name
    from public.tenant_memberships m
    join public.sales s on s.user_id = m.user_id
    join public.tenants t on t.id = m.tenant_id
    left join public.access_roles r on r.id = m.access_role_id
    where m.user_id <> caller
      and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
      and public.crm_call_target_ok(m.user_id, m.tenant_id)
    order by m.user_id,
             exists (select 1 from public.tenant_memberships own
                     where own.user_id = caller and own.tenant_id = m.tenant_id and own.is_default) desc,
             m.tenant_id;
end;
$$;

revoke all on function public.crm_callable_people() from public, anon;
grant execute on function public.crm_callable_people() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Ending stale calls
-- ---------------------------------------------------------------------------

-- Rings over 45 seconds become missed (the callee is told); calls answered
-- over 2 hours ago are closed. Safe for anyone to run: it only ends calls
-- that are already over by the clock.
create or replace function public.crm_expire_direct_calls()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  for c in
    update public.direct_calls
       set status = 'missed', ended_at = now()
     where status = 'ringing' and created_at < now() - interval '45 seconds'
    returning id, tenant_id, caller_id, callee_id, meeting_id, mode
  loop
    update public.meetings set status = 'ended', updated_at = now() where id = c.meeting_id and status <> 'ended';
    insert into public.user_notifications (tenant_id, user_id, notification_type, title, body, payload)
    values (c.tenant_id, c.callee_id, 'call_missed',
            'Missed call from ' || coalesce(public.crm_person_name(c.caller_id), 'a colleague'),
            case when c.mode = 'video' then 'Video call' else 'Voice call' end,
            jsonb_build_object('call_id', c.id));
  end loop;

  with stale as (
    update public.direct_calls
       set status = 'ended', ended_at = now()
     where status = 'accepted' and answered_at < now() - interval '2 hours'
    returning meeting_id
  )
  update public.meetings m set status = 'ended', updated_at = now()
  from stale where m.id = stale.meeting_id and m.status <> 'ended';
end;
$$;

revoke all on function public.crm_expire_direct_calls() from public, anon;
grant execute on function public.crm_expire_direct_calls() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Starting, answering, ending
-- ---------------------------------------------------------------------------

create or replace function public.crm_start_direct_call(_callee uuid, _mode text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  call_tenant bigint;
  prefix text;
  code text := '';
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(8);
  i int;
  caller_name text;
  callee_name text;
  new_meeting bigint;
  new_call bigint;
begin
  if caller is null then
    raise exception 'Sign in to make calls' using errcode = '42501';
  end if;
  if _mode is null or _mode not in ('audio', 'video') then
    raise exception 'Choose a voice or video call' using errcode = '22023';
  end if;
  if _callee is null or _callee = caller then
    raise exception 'You cannot call yourself' using errcode = '22023';
  end if;

  perform public.crm_expire_direct_calls();

  if (select count(*) from public.direct_calls d
      where d.caller_id = caller and d.created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'Too many calls in a short time. Try again in a few minutes.' using errcode = '54000';
  end if;

  -- A company both share where the caller may ring this person; the
  -- caller's default company first.
  select m.tenant_id into call_tenant
  from public.tenant_memberships m
  where m.user_id = _callee and m.status = 'active'
    and public.crm_membership_live(m.effective_from, m.effective_to)
    and public.crm_call_target_ok(_callee, m.tenant_id)
  order by exists (select 1 from public.tenant_memberships own
                   where own.user_id = caller and own.tenant_id = m.tenant_id and own.is_default) desc,
           m.tenant_id
  limit 1;
  if call_tenant is null then
    raise exception 'You cannot call this person' using errcode = '42501';
  end if;

  -- Leaving a call without hanging up must not block the next one.
  with left_open as (
    update public.direct_calls set status = 'ended', ended_at = now()
    where status = 'accepted' and caller = any(array[caller_id, callee_id])
    returning meeting_id
  )
  update public.meetings m set status = 'ended', updated_at = now()
  from left_open where m.id = left_open.meeting_id and m.status <> 'ended';

  if exists (select 1 from public.direct_calls d
             where d.status = 'ringing' and caller = any(array[d.caller_id, d.callee_id])) then
    raise exception 'You already have a call ringing' using errcode = '55000';
  end if;
  if exists (select 1 from public.direct_calls d
             where d.status in ('ringing', 'accepted')
               and _callee = any(array[d.caller_id, d.callee_id])) then
    raise exception 'This person is on another call' using errcode = '55000';
  end if;

  caller_name := coalesce(public.crm_person_name(caller), 'A colleague');
  callee_name := coalesce(public.crm_person_name(_callee), 'a colleague');
  prefix := case call_tenant when 2 then 'AT' when 3 then 'CV' else 'GL' end;
  for i in 0 .. 7 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
    if i = 3 then code := code || '-'; end if;
  end loop;

  insert into public.meetings (tenant_id, title, kind, host_id, scheduled_start, scheduled_end, timezone,
                               status, room_name, join_code, guest_access, max_guests, created_by,
                               created_at, updated_at)
  values (call_tenant, caller_name || ' → ' || callee_name, 'call', caller, now(), now() + interval '1 hour',
          'Asia/Dubai', 'live', prefix || '-ROOM-' || encode(extensions.gen_random_bytes(16), 'hex'),
          prefix || '-' || code, 'closed', 0, caller_name, now(), now())
  returning id into new_meeting;

  insert into public.meeting_participants (meeting_id, user_id, role, invite_status)
  values (new_meeting, _callee, 'attendee', 'invited')
  on conflict (meeting_id, user_id) do nothing;

  insert into public.direct_calls (tenant_id, caller_id, callee_id, meeting_id, mode)
  values (call_tenant, caller, _callee, new_meeting, _mode)
  returning id into new_call;

  insert into public.user_notifications (tenant_id, user_id, notification_type, title, body, payload)
  values (call_tenant, _callee, 'call_incoming', 'Incoming call from ' || caller_name,
          case when _mode = 'video' then 'Video call' else 'Voice call' end,
          jsonb_build_object('call_id', new_call, 'meeting_id', new_meeting));

  return new_call;
end;
$$;

revoke all on function public.crm_start_direct_call(uuid, text) from public, anon;
grant execute on function public.crm_start_direct_call(uuid, text) to authenticated, service_role;

create or replace function public.crm_answer_direct_call(_call_id bigint, _accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.direct_calls;
begin
  if me is null then
    raise exception 'Sign in to answer calls' using errcode = '42501';
  end if;
  perform public.crm_expire_direct_calls();
  select * into c from public.direct_calls where id = _call_id for update;
  if c.id is null or c.callee_id <> me then
    raise exception 'This call is not for you' using errcode = '42501';
  end if;
  -- Answering too late is not an error: the caller learns the call's real
  -- state (missed, cancelled...), and the expiry above is kept.
  if c.status <> 'ringing' then
    return c.status;
  end if;

  if coalesce(_accept, false) then
    -- Hanging around in an older call must not block answering this one.
    with left_open as (
      update public.direct_calls set status = 'ended', ended_at = now()
      where status = 'accepted' and me = any(array[caller_id, callee_id])
      returning meeting_id
    )
    update public.meetings m set status = 'ended', updated_at = now()
    from left_open where m.id = left_open.meeting_id and m.status <> 'ended';
    update public.meeting_participants
       set invite_status = 'admitted', admitted_by = c.caller_id, admitted_at = now()
     where meeting_id = c.meeting_id and user_id = me;
    update public.direct_calls set status = 'accepted', answered_at = now() where id = c.id;
    return 'accepted';
  end if;

  update public.direct_calls set status = 'declined', ended_at = now() where id = c.id;
  update public.meetings set status = 'ended', updated_at = now() where id = c.meeting_id and status <> 'ended';
  return 'declined';
end;
$$;

revoke all on function public.crm_answer_direct_call(bigint, boolean) from public, anon;
grant execute on function public.crm_answer_direct_call(bigint, boolean) to authenticated, service_role;

create or replace function public.crm_end_direct_call(_call_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.direct_calls;
  outcome text;
begin
  if me is null then
    raise exception 'Sign in to manage calls' using errcode = '42501';
  end if;
  select * into c from public.direct_calls where id = _call_id for update;
  if c.id is null or me not in (c.caller_id, c.callee_id) then
    raise exception 'This call is not yours' using errcode = '42501';
  end if;
  if c.status not in ('ringing', 'accepted') then
    return c.status;
  end if;

  outcome := case
    when c.status = 'accepted' then 'ended'
    when me = c.caller_id then 'cancelled'
    else 'declined'
  end;
  update public.direct_calls set status = outcome, ended_at = now() where id = c.id;
  update public.meetings set status = 'ended', updated_at = now() where id = c.meeting_id and status <> 'ended';
  if outcome = 'cancelled' then
    insert into public.user_notifications (tenant_id, user_id, notification_type, title, body, payload)
    values (c.tenant_id, c.callee_id, 'call_missed',
            'Missed call from ' || coalesce(public.crm_person_name(c.caller_id), 'a colleague'),
            case when c.mode = 'video' then 'Video call' else 'Voice call' end,
            jsonb_build_object('call_id', c.id));
  end if;
  return outcome;
end;
$$;

revoke all on function public.crm_end_direct_call(bigint) from public, anon;
grant execute on function public.crm_end_direct_call(bigint) to authenticated, service_role;
