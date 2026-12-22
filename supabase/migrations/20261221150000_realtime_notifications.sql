-- Realtime notifications, phase 1.
--
-- 1. Leads board alerts: the board stores leads in public.deals, which had no
--    notification trigger. Tell the new owner when a lead is assigned to them,
--    and the owner and account manager when a lead is won.
-- 2. Access requests also reach group administrators and people holding a
--    users.manage exception, not only members whose role grants it.
-- 3. Missed calls expire on the server every minute, so a call left ringing
--    when the caller closes the tab still ends and the callee is told.
-- 4. Read notifications older than 90 days are removed nightly.

create extension if not exists pg_cron with schema pg_catalog;

-- ---------------------------------------------------------------------------
-- 1. Leads board (public.deals) alerts
-- ---------------------------------------------------------------------------
create or replace function public.crm_deals_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  owner_user uuid;
  manager_user uuid;
  lead_name text := left(coalesce(nullif(trim(new.name), ''), 'Untitled lead'), 200);
begin
  select s.user_id into owner_user from public.sales s where s.id = new.owner_id;

  if new.owner_id is not null
     and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    -- crm_notify skips the person who made the change.
    perform public.crm_notify(new.tenant_id, owner_user, actor, 'lead_assigned',
      'Lead assigned to you', lead_name,
      jsonb_build_object('deal_id', new.id));
  end if;

  if new.stage = 'WON'
     and (tg_op = 'INSERT' or old.stage is distinct from 'WON') then
    perform public.crm_notify(new.tenant_id, owner_user, actor, 'lead_won',
      'Lead won', lead_name, jsonb_build_object('deal_id', new.id));
    select s.user_id into manager_user from public.sales s where s.id = new.sales_id;
    if manager_user is distinct from owner_user then
      perform public.crm_notify(new.tenant_id, manager_user, actor, 'lead_won',
        'Lead won', lead_name, jsonb_build_object('deal_id', new.id));
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.crm_deals_notify() from public, anon, authenticated;

drop trigger if exists crm_deals_notify on public.deals;
create trigger crm_deals_notify
  after insert or update of owner_id, stage on public.deals
  for each row execute function public.crm_deals_notify();

-- ---------------------------------------------------------------------------
-- 2. Access requests notify everyone who can decide them
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_request_access(_tenant_id bigint, _permission_key text, _reason text, _requested_until timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Approvers: everyone who can decide the request, mirroring
  -- crm_has_permission(user, 'users.manage', _tenant_id), which cannot be
  -- asked about another user from here: group administrators, plus live
  -- members of the company whose role grants users.manage or who hold an
  -- allow exception for it, minus anyone with a live deny exception
  -- (denials take precedence over role grants).
  for approver in
    with live_people as (
      select s.user_id, coalesce(s.administrator, false) as is_admin
        from public.sales s
       where s.user_id is not null and s.user_id <> caller
         and not coalesce(s.disabled, false)
         and coalesce(s.status, 'active') = 'active' and s.deleted_at is null
    ),
    live_members as (
      select m.user_id, m.access_role_id from public.tenant_memberships m
       where m.tenant_id = _tenant_id and m.status = 'active'
         and public.crm_membership_live(m.effective_from, m.effective_to)
    ),
    overrides as (
      select distinct on (o.user_id) o.user_id, o.effect
        from public.user_permission_overrides o
       where o.permission_key = 'users.manage'
         and (o.tenant_id is null or o.tenant_id = _tenant_id)
         and (o.expires_at is null or o.expires_at > now())
       order by o.user_id, (o.tenant_id is not null) desc, o.created_at desc
    )
    select p.user_id from live_people p where p.is_admin
    union
    select p.user_id from live_people p
      join live_members m on m.user_id = p.user_id
      left join overrides o on o.user_id = p.user_id
     where coalesce(o.effect, '') <> 'deny'
       and (o.effect = 'allow' or exists (
             select 1 from public.access_role_permissions rp
              where rp.role_id = m.access_role_id
                and rp.permission_key = 'users.manage' and rp.allowed))
  loop
    perform public.crm_notify(_tenant_id, approver.user_id, caller, 'access_request',
      public.crm_person_name(caller) || ' requested access',
      _permission_key || ': ' || left(trim(_reason), 200),
      jsonb_build_object('request_id', new_id));
  end loop;
  return new_id;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Server-side expiry of unanswered calls
-- ---------------------------------------------------------------------------
select cron.unschedule(jobid) from cron.job where jobname = 'expire-direct-calls';
select cron.schedule(
  'expire-direct-calls',
  '* * * * *',
  $job$select public.crm_expire_direct_calls();$job$
);

-- ---------------------------------------------------------------------------
-- 4. Notification retention
-- ---------------------------------------------------------------------------
create or replace function public.crm_purge_read_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  delete from public.user_notifications
   where read_at is not null and read_at < now() - interval '90 days';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.crm_purge_read_notifications() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'purge-read-notifications';
select cron.schedule(
  'purge-read-notifications',
  '30 22 * * *',
  $job$select public.crm_purge_read_notifications();$job$
);
