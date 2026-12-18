-- User lifecycle: dated (temporary) access, expiry, offboarding with handover,
-- access requests and periodic access reviews.
--
-- 1. A membership grants access only between effective_from and effective_to.
--    The core permission functions check the dates live, so access ends at the
--    exact moment; crm_expire_memberships() then marks expired rows as ended
--    (for display, audit and the secondary helpers that only read status).
-- 2. crm_offboard_user hands every open record of a leaver to a colleague,
--    ends their memberships and deactivates the account in one transaction.
-- 3. access_requests / access_reviews keep a trail of who asked, who decided
--    and who confirmed each person's access.

-- ---------------------------------------------------------------------------
-- 1. Dated access
-- ---------------------------------------------------------------------------
create or replace function public.crm_membership_live(_from timestamptz, _to timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (_from is null or _from <= now()) and (_to is null or _to > now());
$$;

alter table public.tenant_memberships
  add column if not exists expiry_notified_at timestamptz;

alter table public.tenant_memberships
  drop constraint if exists tenant_memberships_effective_window_check;
alter table public.tenant_memberships
  add constraint tenant_memberships_effective_window_check
  check (effective_to is null or effective_from is null or effective_to > effective_from);

CREATE OR REPLACE FUNCTION public.crm_has_permission(_user_id uuid, _permission_key text, _tenant_id bigint DEFAULT NULL::bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  override_effect text;
begin
  if auth.role() <> 'service_role' and _user_id is distinct from auth.uid() then
    return false;
  end if;

  if not exists (
    select 1 from public.sales s
    where s.user_id = _user_id
      and coalesce(s.disabled, false) = false
      and coalesce(s.status, 'active') = 'active'
      and s.deleted_at is null
  ) then
    return false;
  end if;

  -- Preserve the existing administrator behavior while access roles are rolled out.
  if exists (select 1 from public.sales s where s.user_id = _user_id and s.administrator) then
    return true;
  end if;

  select o.effect into override_effect
  from public.user_permission_overrides o
  where o.user_id = _user_id
    and o.permission_key = _permission_key
    and (o.tenant_id is null or o.tenant_id = _tenant_id)
    and (o.expires_at is null or o.expires_at > now())
  order by (o.tenant_id is not null) desc, o.created_at desc
  limit 1;

  if override_effect is not null then
    return override_effect = 'allow';
  end if;

  return exists (
    select 1
    from public.tenant_memberships m
    join public.access_role_permissions rp on rp.role_id = m.access_role_id
    join public.access_roles r on r.id = m.access_role_id and r.is_active
    where m.user_id = _user_id
      and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
      and ((_tenant_id is null and rp.data_scope = 'group') or (_tenant_id is not null and (m.tenant_id = _tenant_id or rp.data_scope = 'group')))
      and rp.permission_key = _permission_key
      and rp.allowed
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.crm_permission_scope(_user_id uuid, _permission_key text, _tenant_id bigint DEFAULT NULL::bigint)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  override_row record;
  permission_scope text;
begin
  if auth.role() <> 'service_role' and _user_id is distinct from auth.uid() then
    return null;
  end if;
  if not exists (
    select 1 from public.sales s
    where s.user_id = _user_id
      and coalesce(s.disabled, false) = false
      and coalesce(s.status, 'active') = 'active'
      and s.deleted_at is null
  ) then
    return null;
  end if;
  if exists (select 1 from public.sales s where s.user_id = _user_id and s.administrator) then
    return 'group';
  end if;

  select o.effect, o.data_scope into override_row
  from public.user_permission_overrides o
  where o.user_id = _user_id
    and o.permission_key = _permission_key
    and (o.tenant_id is null or o.tenant_id = _tenant_id)
    and (o.expires_at is null or o.expires_at > now())
  order by (o.tenant_id is not null) desc, o.created_at desc
  limit 1;
  if found then
    return case when override_row.effect = 'allow' then override_row.data_scope end;
  end if;

  select rp.data_scope into permission_scope
  from public.tenant_memberships m
  join public.access_role_permissions rp on rp.role_id = m.access_role_id
  join public.access_roles r on r.id = m.access_role_id and r.is_active
  where m.user_id = _user_id
    and m.status = 'active'
    and public.crm_membership_live(m.effective_from, m.effective_to)
    and ((_tenant_id is null and rp.data_scope = 'group')
      or (_tenant_id is not null and (m.tenant_id = _tenant_id or rp.data_scope = 'group')))
    and rp.permission_key = _permission_key
    and rp.allowed
  order by public.crm_scope_rank(rp.data_scope) desc
  limit 1;
  return permission_scope;
end;
$function$;

CREATE OR REPLACE FUNCTION public.crm_is_tenant_member(tid bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.tenant_memberships m
    where m.user_id = auth.uid()
      and m.tenant_id = tid
      and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
  );
$function$;

CREATE OR REPLACE FUNCTION public.crm_scope_user_ids(_user_id uuid, _tenant_id bigint, _scope text)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  team uuid[];
begin
  if auth.role() <> 'service_role' and _user_id is distinct from auth.uid() then
    return array[]::uuid[];
  end if;
  if _scope in ('tenant', 'group') then
    return null;
  end if;
  if _scope = 'own' or _tenant_id is null then
    return array[_user_id];
  end if;

  with recursive reports(uid, depth) as (
    select _user_id, 0
    union
    select m.user_id, r.depth + 1
    from reports r
    join public.tenant_memberships m
      on m.manager_user_id = r.uid and m.tenant_id = _tenant_id and m.status = 'active'
        and public.crm_membership_live(m.effective_from, m.effective_to)
    where r.depth < 50
  )
  select array_agg(distinct uid) into team from reports;

  if _scope = 'team' then
    return team;
  end if;

  -- department: the team plus everyone in the departments the user belongs
  -- to or heads in this company.
  return array(
    select unnest(team)
    union
    select m.user_id
    from public.tenant_memberships m
    where m.tenant_id = _tenant_id
      and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
      and m.department_id in (
        select own_m.department_id from public.tenant_memberships own_m
        where own_m.user_id = _user_id and own_m.tenant_id = _tenant_id and own_m.department_id is not null
          and own_m.status = 'active' and public.crm_membership_live(own_m.effective_from, own_m.effective_to)
        union
        select d.id from public.departments d
        where d.tenant_id = _tenant_id and d.head_user_id = _user_id and d.is_active
      )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.crm_assignable_users(_tenant_id bigint, _permission_key text)
 RETURNS TABLE(user_id uuid, sale_id bigint, first_name text, last_name text, email text, department_id bigint, department_name text, manager_user_id uuid, role_label text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  caller uuid := auth.uid();
  caller_scope text;
  members uuid[];
begin
  if caller is null or _tenant_id is null then
    return;
  end if;
  caller_scope := public.crm_permission_scope(caller, _permission_key, _tenant_id);
  if caller_scope is null then
    return;
  end if;
  members := public.crm_scope_user_ids(caller, _tenant_id, caller_scope);
  return query
    select m.user_id, s.id, s.first_name, s.last_name, s.email::text,
           m.department_id, d.name, m.manager_user_id, r.label
    from public.tenant_memberships m
    join public.sales s on s.user_id = m.user_id
      and not coalesce(s.disabled, false) and coalesce(s.status, 'active') = 'active' and s.deleted_at is null
    left join public.departments d on d.id = m.department_id
    left join public.access_roles r on r.id = m.access_role_id
    where m.tenant_id = _tenant_id
      and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
      and (members is null or m.user_id = any(members))
    order by s.first_name, s.last_name;
end;
$function$;

-- Sets or clears the end date of a person's access in the given companies.
-- Called by the user-access edge function right after crm_assign_user_access.
create or replace function public.crm_set_membership_window(
  _actor_id uuid,
  _user_id uuid,
  _tenant_ids bigint[],
  _effective_to timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  tid bigint;
begin
  if auth.role() <> 'service_role' or _actor_id = _user_id then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _effective_to is not null and (_effective_to <= now() or _effective_to > now() + interval '180 days') then
    raise exception using errcode = '22023', message = 'Temporary access must end within the next 180 days';
  end if;
  foreach tid in array coalesce(_tenant_ids, array[]::bigint[]) loop
    if not public.crm_has_permission(_actor_id, 'users.manage', tid) then
      raise exception using errcode = '42501', message = 'Permission denied for an assigned company';
    end if;
  end loop;
  update public.tenant_memberships
     set effective_to = _effective_to,
         is_temporary = _effective_to is not null,
         expiry_notified_at = null
   where user_id = _user_id and tenant_id = any(_tenant_ids) and status = 'active';
  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (_actor_id, _user_id, _tenant_ids[1],
          case when _effective_to is null then 'user.access.permanent' else 'user.access.temporary' end,
          jsonb_build_object('tenant_ids', to_jsonb(_tenant_ids), 'effective_to', _effective_to));
  return true;
end;
$$;

-- Ends memberships whose end date has passed and warns people 7 days ahead.
-- Idempotent and safe for any signed-in user to call: it only applies dates
-- that an administrator already set.
create or replace function public.crm_expire_memberships()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired_count integer := 0;
  row_ record;
begin
  if auth.role() <> 'service_role' and auth.uid() is null then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;

  for row_ in
    update public.tenant_memberships m
       set status = 'ended', is_default = false
     where m.status = 'active' and m.effective_to is not null and m.effective_to <= now()
     returning m.user_id, m.tenant_id, m.manager_user_id, m.effective_to
  loop
    expired_count := expired_count + 1;
    insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
    -- No human actor: the schedule set by an administrator ran out. The
    -- caller who triggered the sweep is recorded, or the person themselves.
    values (coalesce(auth.uid(), row_.user_id), row_.user_id, row_.tenant_id, 'user.access.expired',
            jsonb_build_object('effective_to', row_.effective_to, 'automatic', true));
    perform public.crm_notify(row_.tenant_id, row_.user_id, null, 'access_expired',
      'Your temporary access has ended',
      'Ask your manager or request access again if you still need it.',
      jsonb_build_object('tenant_id', row_.tenant_id));
    perform public.crm_notify(row_.tenant_id, row_.manager_user_id, null, 'access_expired',
      public.crm_person_name(row_.user_id) || '''s temporary access has ended',
      'Their access to this company ended as scheduled.',
      jsonb_build_object('tenant_id', row_.tenant_id, 'user_id', row_.user_id));
  end loop;

  for row_ in
    update public.tenant_memberships m
       set expiry_notified_at = now()
     where m.status = 'active' and m.effective_to is not null
       and m.effective_to > now() and m.effective_to <= now() + interval '7 days'
       and m.expiry_notified_at is null
     returning m.user_id, m.tenant_id, m.manager_user_id, m.effective_to
  loop
    perform public.crm_notify(row_.tenant_id, row_.user_id, null, 'access_expiring',
      'Your temporary access ends soon',
      'Access ends on ' || to_char(row_.effective_to at time zone 'Asia/Dubai', 'DD Mon YYYY') || '.',
      jsonb_build_object('tenant_id', row_.tenant_id, 'effective_to', row_.effective_to));
    perform public.crm_notify(row_.tenant_id, row_.manager_user_id, null, 'access_expiring',
      'Review access for ' || public.crm_person_name(row_.user_id),
      'Their temporary access ends on ' || to_char(row_.effective_to at time zone 'Asia/Dubai', 'DD Mon YYYY') || '.',
      jsonb_build_object('tenant_id', row_.tenant_id, 'user_id', row_.user_id));
  end loop;

  return expired_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Offboarding
-- ---------------------------------------------------------------------------

-- What would move to the handover person; shown before confirming.
create or replace function public.crm_offboarding_preview(_actor_id uuid, _user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  leaver_sale bigint;
  tid bigint;
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  for tid in select tenant_id from public.tenant_memberships where user_id = _user_id and status = 'active' loop
    if not public.crm_has_permission(_actor_id, 'users.manage', tid) then
      raise exception using errcode = '42501', message = 'Permission denied for this company';
    end if;
  end loop;
  select id into leaver_sale from public.sales where user_id = _user_id;
  if leaver_sale is null then
    raise exception using errcode = 'P0002', message = 'User not found';
  end if;
  return jsonb_build_object(
    'leads', (select count(*) from public.leads where owner_id = leaver_sale and archived_at is null),
    'deals', (select count(*) from public.deals where (owner_id = leaver_sale or sales_id = leaver_sale) and archived_at is null),
    'contacts', (select count(*) from public.contacts where sales_id = leaver_sale),
    'organizations', (select count(*) from public.organizations where sales_id = leaver_sale),
    'tasks', (select count(*) from public.tasks where (assignee_user_id = _user_id or (assignee_user_id is null and sales_id = leaver_sale)) and status not in ('done', 'cancelled')),
    'recurring_tasks', (select count(*) from public.task_recurrences where assignee_user_id = _user_id and is_active),
    'projects', (select count(*) from public.projects where engineer_id = leaver_sale and status not in ('completed', 'cancelled'))
                + (select count(*) from public.project_members where user_id = _user_id),
    'direct_reports', (select count(*) from public.tenant_memberships where manager_user_id = _user_id and status = 'active'),
    'departments', (select count(*) from public.departments where head_user_id = _user_id and is_active)
  );
end;
$$;

create or replace function public.crm_offboard_user(
  _actor_id uuid,
  _user_id uuid,
  _handover_to uuid,
  _reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  leaver_sale bigint;
  handover_sale bigint;
  tid bigint;
  tenant_ids bigint[];
  n integer;
  counts jsonb := '{}'::jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _user_id = _actor_id then
    raise exception using errcode = '42501', message = 'You cannot offboard yourself';
  end if;
  if _handover_to is null or _handover_to = _user_id then
    raise exception using errcode = '22023', message = 'Choose a different person to take over the work';
  end if;
  if length(trim(coalesce(_reason, ''))) < 5 or length(_reason) > 500 then
    raise exception using errcode = '22023', message = 'Give a reason (5 to 500 characters)';
  end if;

  select id into leaver_sale from public.sales where user_id = _user_id;
  select id into handover_sale from public.sales
   where user_id = _handover_to and not coalesce(disabled, false)
     and coalesce(status, 'active') = 'active' and deleted_at is null;
  if leaver_sale is null then
    raise exception using errcode = 'P0002', message = 'User not found';
  end if;
  if handover_sale is null then
    raise exception using errcode = '22023', message = 'The handover person must be an active user';
  end if;

  select array_agg(distinct m.tenant_id) into tenant_ids
    from public.tenant_memberships m where m.user_id = _user_id and m.status = 'active';
  foreach tid in array coalesce(tenant_ids, array[]::bigint[]) loop
    if not public.crm_has_permission(_actor_id, 'users.manage', tid) then
      raise exception using errcode = '42501', message = 'Permission denied for this company';
    end if;
    if not exists (
      select 1 from public.tenant_memberships h
       where h.user_id = _handover_to and h.tenant_id = tid and h.status = 'active'
         and public.crm_membership_live(h.effective_from, h.effective_to)
    ) then
      raise exception using errcode = '22023',
        message = 'The handover person must belong to every company the leaver works in';
    end if;
  end loop;

  -- Account status first: this also applies the last-administrator guards
  -- and the users.manage check, and audits the status change.
  perform public.crm_set_user_access_status(_actor_id, _user_id, 'deactivated');

  update public.leads set owner_id = handover_sale where owner_id = leaver_sale and archived_at is null;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('leads', n);
  update public.deals
     set owner_id = case when owner_id = leaver_sale then handover_sale else owner_id end,
         sales_id = case when sales_id = leaver_sale then handover_sale else sales_id end
   where (owner_id = leaver_sale or sales_id = leaver_sale) and archived_at is null;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('deals', n);
  update public.contacts set sales_id = handover_sale where sales_id = leaver_sale;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('contacts', n);
  update public.organizations set sales_id = handover_sale where sales_id = leaver_sale;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('organizations', n);
  update public.tasks
     set assignee_user_id = _handover_to, sales_id = handover_sale
   where (assignee_user_id = _user_id or (assignee_user_id is null and sales_id = leaver_sale))
     and status not in ('done', 'cancelled');
  get diagnostics n = row_count; counts := counts || jsonb_build_object('tasks', n);
  update public.task_recurrences set assignee_user_id = _handover_to, updated_at = now()
   where assignee_user_id = _user_id and is_active;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('recurring_tasks', n);
  update public.projects set engineer_id = handover_sale
   where engineer_id = leaver_sale and status not in ('completed', 'cancelled');
  get diagnostics n = row_count; counts := counts || jsonb_build_object('projects', n);
  delete from public.project_members pm
   where pm.user_id = _user_id
     and exists (select 1 from public.project_members h where h.project_id = pm.project_id and h.user_id = _handover_to);
  update public.project_members set user_id = _handover_to where user_id = _user_id;
  update public.tenant_memberships set manager_user_id = _handover_to
   where manager_user_id = _user_id and status = 'active' and user_id <> _handover_to;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('direct_reports', n);
  update public.departments set head_user_id = _handover_to where head_user_id = _user_id;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('departments', n);

  update public.tenant_memberships
     set status = 'ended', is_default = false,
         effective_to = case when effective_to is null or effective_to > now() then now() else effective_to end,
         effective_from = case when effective_from is null or effective_from < now() then effective_from else now() - interval '1 second' end
   where user_id = _user_id and status in ('active', 'provisional', 'suspended');
  update public.user_permission_overrides set expires_at = now()
   where user_id = _user_id and (expires_at is null or expires_at > now());

  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (_actor_id, _user_id, tenant_ids[1], 'user.offboarded',
          jsonb_build_object('handover_to', _handover_to, 'reason', trim(_reason), 'moved', counts,
                             'tenant_ids', to_jsonb(tenant_ids)));
  perform public.crm_notify(tenant_ids[1], _handover_to, _actor_id, 'handover',
    'Work handed over from ' || public.crm_person_name(_user_id),
    'Open leads, deals, tasks and projects were assigned to you.',
    jsonb_build_object('from_user_id', _user_id, 'moved', counts));
  return counts;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Access requests
-- ---------------------------------------------------------------------------
create table if not exists public.access_requests (
  id bigint generated by default as identity primary key,
  tenant_id bigint not null references public.tenants(id),
  requester_user_id uuid not null references auth.users(id),
  permission_key text not null references public.access_permissions(permission_key),
  reason text not null,
  requested_until timestamptz,
  status text not null default 'pending',
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_note text,
  granted_until timestamptz,
  created_at timestamptz not null default now(),
  constraint access_requests_status_check check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  constraint access_requests_reason_check check (length(trim(reason)) between 5 and 500),
  constraint access_requests_note_check check (decision_note is null or length(decision_note) <= 500),
  constraint access_requests_decider_check check (decided_by is null or decided_by <> requester_user_id)
);
create unique index if not exists access_requests_one_pending
  on public.access_requests (requester_user_id, tenant_id, permission_key) where status = 'pending';
create index if not exists access_requests_tenant_status on public.access_requests (tenant_id, status);

alter table public.access_requests enable row level security;
drop policy if exists access_requests_select on public.access_requests;
create policy access_requests_select on public.access_requests
  for select to authenticated
  using (
    requester_user_id = (select auth.uid())
    or public.crm_has_permission((select auth.uid()), 'users.manage', tenant_id)
  );
revoke all on public.access_requests from anon, authenticated;
grant select on public.access_requests to authenticated;

create or replace function public.crm_request_access(
  _tenant_id bigint,
  _permission_key text,
  _reason text,
  _requested_until timestamptz default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  new_id bigint;
  approver record;
begin
  if caller is null or not exists (
    select 1 from public.sales s where s.user_id = caller and not coalesce(s.disabled, false)
      and coalesce(s.status, 'active') = 'active' and s.deleted_at is null
  ) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if not public.crm_is_tenant_member(_tenant_id) then
    raise exception using errcode = '42501', message = 'You can only request access in your own company';
  end if;
  if not exists (select 1 from public.access_permissions where permission_key = _permission_key) then
    raise exception using errcode = '22023', message = 'Unknown permission';
  end if;
  if public.crm_has_permission(caller, _permission_key, _tenant_id) then
    raise exception using errcode = '22023', message = 'You already have this access';
  end if;
  if _requested_until is not null and (_requested_until <= now() or _requested_until > now() + interval '180 days') then
    raise exception using errcode = '22023', message = 'Requested access must end within the next 180 days';
  end if;
  if (select count(*) from public.access_requests
       where requester_user_id = caller and created_at > now() - interval '1 day') >= 10 then
    raise exception using errcode = '54000', message = 'Too many requests today; try again tomorrow';
  end if;
  if exists (select 1 from public.access_requests
              where requester_user_id = caller and tenant_id = _tenant_id
                and permission_key = _permission_key and status = 'pending') then
    raise exception using errcode = '22023', message = 'You already have a pending request for this access';
  end if;
  insert into public.access_requests (tenant_id, requester_user_id, permission_key, reason, requested_until)
  values (_tenant_id, caller, _permission_key, trim(coalesce(_reason, '')), _requested_until)
  returning id into new_id;

  for approver in
    select distinct m.user_id from public.tenant_memberships m
     join public.access_role_permissions rp on rp.role_id = m.access_role_id
     where m.tenant_id = _tenant_id and m.status = 'active' and m.user_id <> caller
       and public.crm_membership_live(m.effective_from, m.effective_to)
       and rp.permission_key = 'users.manage' and rp.allowed
  loop
    perform public.crm_notify(_tenant_id, approver.user_id, caller, 'access_request',
      public.crm_person_name(caller) || ' requested access',
      _permission_key || ': ' || left(trim(_reason), 200),
      jsonb_build_object('request_id', new_id));
  end loop;
  return new_id;
end;
$$;

create or replace function public.crm_cancel_access_request(_request_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.access_requests set status = 'cancelled'
   where id = _request_id and requester_user_id = auth.uid() and status = 'pending';
  if not found then
    raise exception using errcode = 'P0002', message = 'Request not found';
  end if;
  return true;
end;
$$;

-- Approving grants a permission exception (crm_save_user_permission_override),
-- which applies every existing guard: no self-grant, no broader scope than the
-- approver holds, no changes to group administrators.
create or replace function public.crm_decide_access_request(
  _actor_id uuid,
  _request_id bigint,
  _approve boolean,
  _note text,
  _granted_until timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  req public.access_requests%rowtype;
  grant_scope text;
  clean_note text := nullif(trim(coalesce(_note, '')), '');
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  select * into req from public.access_requests where id = _request_id for update;
  if not found or req.status <> 'pending' then
    raise exception using errcode = 'P0002', message = 'This request is no longer pending';
  end if;
  if req.requester_user_id = _actor_id then
    raise exception using errcode = '42501', message = 'You cannot decide your own request';
  end if;
  if not public.crm_has_permission(_actor_id, 'users.manage', req.tenant_id) then
    raise exception using errcode = '42501', message = 'Permission denied for this company';
  end if;
  if not _approve and length(coalesce(clean_note, '')) < 3 then
    raise exception using errcode = '22023', message = 'Explain why the request is declined';
  end if;
  if _approve then
    if _granted_until is not null and (_granted_until <= now() or _granted_until > now() + interval '180 days') then
      raise exception using errcode = '22023', message = 'Granted access must end within the next 180 days';
    end if;
    grant_scope := case when public.crm_record_scoped_module(req.permission_key) then 'own' else 'tenant' end;
    perform public.crm_save_user_permission_override(
      _actor_id, req.requester_user_id, req.tenant_id, req.permission_key, 'allow', grant_scope,
      'Access request #' || req.id || ': ' || left(req.reason, 400), _granted_until);
  end if;
  update public.access_requests
     set status = case when _approve then 'approved' else 'rejected' end,
         decided_by = _actor_id, decided_at = now(), decision_note = clean_note,
         granted_until = case when _approve then _granted_until end
   where id = _request_id;
  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (_actor_id, req.requester_user_id, req.tenant_id,
          case when _approve then 'access_request.approved' else 'access_request.rejected' end,
          jsonb_build_object('request_id', req.id, 'permission_key', req.permission_key,
                             'granted_until', _granted_until, 'note', clean_note));
  perform public.crm_notify(req.tenant_id, req.requester_user_id, _actor_id, 'access_request',
    case when _approve then 'Your access request was approved' else 'Your access request was declined' end,
    req.permission_key || coalesce(': ' || clean_note, ''),
    jsonb_build_object('request_id', req.id));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Periodic access reviews
-- ---------------------------------------------------------------------------
create table if not exists public.access_reviews (
  id bigint generated by default as identity primary key,
  tenant_id bigint not null references public.tenants(id),
  started_by uuid not null references auth.users(id),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create unique index if not exists access_reviews_one_open
  on public.access_reviews (tenant_id) where completed_at is null;

create table if not exists public.access_review_items (
  id bigint generated by default as identity primary key,
  review_id bigint not null references public.access_reviews(id) on delete cascade,
  membership_id bigint not null references public.tenant_memberships(id),
  user_id uuid not null,
  role_label text,
  effective_to timestamptz,
  decision text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  note text,
  constraint access_review_items_decision_check check (decision is null or decision in ('keep', 'revoke')),
  constraint access_review_items_note_check check (note is null or length(note) <= 500),
  unique (review_id, membership_id)
);

alter table public.access_reviews enable row level security;
alter table public.access_review_items enable row level security;
drop policy if exists access_reviews_select on public.access_reviews;
create policy access_reviews_select on public.access_reviews
  for select to authenticated
  using (public.crm_has_permission((select auth.uid()), 'users.manage', tenant_id));
drop policy if exists access_review_items_select on public.access_review_items;
create policy access_review_items_select on public.access_review_items
  for select to authenticated
  using (exists (
    select 1 from public.access_reviews r
     where r.id = review_id
       and public.crm_has_permission((select auth.uid()), 'users.manage', r.tenant_id)
  ));
revoke all on public.access_reviews, public.access_review_items from anon, authenticated;
grant select on public.access_reviews, public.access_review_items to authenticated;

create or replace function public.crm_start_access_review(_tenant_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  new_review_id bigint;
begin
  if caller is null or not public.crm_has_permission(caller, 'users.manage', _tenant_id) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  select id into new_review_id from public.access_reviews where tenant_id = _tenant_id and completed_at is null;
  if new_review_id is not null then
    return new_review_id;
  end if;
  insert into public.access_reviews (tenant_id, started_by) values (_tenant_id, caller) returning id into new_review_id;
  insert into public.access_review_items (review_id, membership_id, user_id, role_label, effective_to)
  select new_review_id, m.id, m.user_id, r.label, m.effective_to
    from public.tenant_memberships m
    left join public.access_roles r on r.id = m.access_role_id
   where m.tenant_id = _tenant_id and m.status = 'active'
     and public.crm_membership_live(m.effective_from, m.effective_to);
  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (caller, null, _tenant_id, 'access_review.started', jsonb_build_object('review_id', new_review_id));
  return new_review_id;
end;
$$;

create or replace function public.crm_review_access_item(_item_id bigint, _decision text, _note text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  item record;
  clean_note text := nullif(trim(coalesce(_note, '')), '');
begin
  select i.id, i.review_id, i.membership_id, i.user_id, r.tenant_id, r.completed_at into item
    from public.access_review_items i join public.access_reviews r on r.id = i.review_id
   where i.id = _item_id for update of i;
  if not found then
    raise exception using errcode = 'P0002', message = 'Review item not found';
  end if;
  if caller is null or not public.crm_has_permission(caller, 'users.manage', item.tenant_id) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if item.completed_at is not null then
    raise exception using errcode = '22023', message = 'This review is already completed';
  end if;
  if _decision is null or _decision not in ('keep', 'revoke') then
    raise exception using errcode = '22023', message = 'Choose keep or revoke';
  end if;
  if _decision = 'revoke' then
    if item.user_id = caller then
      raise exception using errcode = '42501', message = 'You cannot revoke your own access';
    end if;
    if length(coalesce(clean_note, '')) < 3 then
      raise exception using errcode = '22023', message = 'Say why the access is revoked';
    end if;
    if exists (
      select 1 from public.tenant_memberships m join public.access_roles r on r.id = m.access_role_id
       where m.id = item.membership_id and r.role_key = 'super_admin'
    ) or exists (select 1 from public.sales s where s.user_id = item.user_id and s.administrator) then
      raise exception using errcode = '42501', message = 'Change a Super Admin''s access from the Users tab';
    end if;
    update public.tenant_memberships set status = 'ended', is_default = false
     where id = item.membership_id and status = 'active';
    perform public.crm_notify(item.tenant_id, item.user_id, caller, 'access_revoked',
      'Your access to this company was removed', 'Removed during an access review.',
      jsonb_build_object('tenant_id', item.tenant_id));
  end if;
  update public.access_review_items
     set decision = _decision, reviewed_by = caller, reviewed_at = now(), note = clean_note
   where id = _item_id;
  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (caller, item.user_id, item.tenant_id, 'access_review.' || _decision,
          jsonb_build_object('review_id', item.review_id, 'note', clean_note));
  if not exists (select 1 from public.access_review_items where review_id = item.review_id and decision is null) then
    update public.access_reviews set completed_at = now() where id = item.review_id;
    insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
    values (caller, null, item.tenant_id, 'access_review.completed', jsonb_build_object('review_id', item.review_id));
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.crm_set_membership_window(uuid, uuid, bigint[], timestamptz) from public, anon, authenticated;
revoke all on function public.crm_offboarding_preview(uuid, uuid) from public, anon, authenticated;
revoke all on function public.crm_offboard_user(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.crm_decide_access_request(uuid, bigint, boolean, text, timestamptz) from public, anon, authenticated;
grant execute on function public.crm_set_membership_window(uuid, uuid, bigint[], timestamptz) to service_role;
grant execute on function public.crm_offboarding_preview(uuid, uuid) to service_role;
grant execute on function public.crm_offboard_user(uuid, uuid, uuid, text) to service_role;
grant execute on function public.crm_decide_access_request(uuid, bigint, boolean, text, timestamptz) to service_role;

revoke all on function public.crm_expire_memberships() from public, anon;
revoke all on function public.crm_request_access(bigint, text, text, timestamptz) from public, anon;
revoke all on function public.crm_cancel_access_request(bigint) from public, anon;
revoke all on function public.crm_start_access_review(bigint) from public, anon;
revoke all on function public.crm_review_access_item(bigint, text, text) from public, anon;
grant execute on function public.crm_expire_memberships() to authenticated, service_role;
grant execute on function public.crm_request_access(bigint, text, text, timestamptz) to authenticated;
grant execute on function public.crm_cancel_access_request(bigint) to authenticated;
grant execute on function public.crm_start_access_review(bigint) to authenticated;
grant execute on function public.crm_review_access_item(bigint, text, text) to authenticated;
grant execute on function public.crm_membership_live(timestamptz, timestamptz) to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.access_requests;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
