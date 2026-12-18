-- User module: only a Super Admin grants admin powers, admins can see a
-- person's effective access, and CRM profile names survive sign-ins.
--
-- "Admin powers" are users.* / roles.* create, edit, delete and manage. A
-- Company Admin can still add staff and give them job roles in their company,
-- but cannot create or change another admin. crm_assign_user_access,
-- crm_save_user_permission_override and crm_save_access_role are the live
-- definitions with only that check added.

create or replace function public.crm_is_admin_grant(_permission_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(_permission_key ~ '^(users|roles)\.(manage|create|edit|delete)$', false)
$$;

create or replace function public.crm_is_super_admin(_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  return exists (
    select 1 from public.sales s
    where s.user_id = _user_id and s.administrator
      and not coalesce(s.disabled, false) and coalesce(s.status, 'active') = 'active' and s.deleted_at is null
  ) or exists (
    select 1 from public.tenant_memberships m
    join public.access_roles r on r.id = m.access_role_id
    where m.user_id = _user_id and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
      and r.role_key = 'super_admin' and r.is_active
  );
end;
$$;

-- True when the person currently holds any admin power, through a legacy
-- administrator flag, a role, or an active exception.
create or replace function public.crm_holds_admin_grant(_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  return exists (
    select 1 from public.sales s where s.user_id = _user_id and s.administrator
  ) or exists (
    select 1 from public.tenant_memberships m
    join public.access_roles r on r.id = m.access_role_id and r.is_active
    join public.access_role_permissions rp on rp.role_id = m.access_role_id
    where m.user_id = _user_id and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
      and rp.allowed and public.crm_is_admin_grant(rp.permission_key)
  ) or exists (
    select 1 from public.user_permission_overrides o
    where o.user_id = _user_id and o.effect = 'allow'
      and (o.expires_at is null or o.expires_at > now())
      and public.crm_is_admin_grant(o.permission_key)
  );
end;
$$;

revoke all on function public.crm_is_super_admin(uuid) from public, anon, authenticated;
revoke all on function public.crm_holds_admin_grant(uuid) from public, anon, authenticated;
grant execute on function public.crm_is_super_admin(uuid) to service_role;
grant execute on function public.crm_holds_admin_grant(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.crm_assign_user_access(_actor_id uuid, _target_user_id uuid, _access_role_id bigint, _tenant_ids bigint[], _default_tenant_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  role_row public.access_roles%rowtype;
  prior_membership record;
  role_permission record;
  tenant_loop bigint;
  actor_scope text;
  scope_rank jsonb := '{"own":1,"team":2,"department":3,"tenant":4,"group":5}'::jsonb;
begin
  if auth.role() <> 'service_role' or _actor_id = _target_user_id then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _tenant_ids is null or cardinality(_tenant_ids) < 1 or cardinality(_tenant_ids) > 3 or not (_default_tenant_id = any(_tenant_ids)) then
    raise exception using errcode = '22023', message = 'Invalid operating-company assignment';
  end if;
  for prior_membership in
    select tenant_id from public.tenant_memberships where user_id = _target_user_id and status = 'active'
  loop
    if not public.crm_has_permission(_actor_id, 'users.manage', prior_membership.tenant_id) then
      raise exception using errcode = '42501', message = 'Permission denied for an existing company membership';
    end if;
  end loop;
  foreach tenant_loop in array _tenant_ids loop
    if not public.crm_has_permission(_actor_id, 'users.manage', tenant_loop) then
      raise exception using errcode = '42501', message = 'Permission denied for an assigned company';
    end if;
  end loop;
  if not exists (select 1 from public.sales where user_id = _target_user_id and not disabled and status = 'active' and deleted_at is null) then
    raise exception using errcode = '22023', message = 'Target user is not active';
  end if;
  select * into role_row from public.access_roles where id = _access_role_id and is_active;
  if not found or (role_row.tenant_id is not null and exists (select 1 from unnest(_tenant_ids) tid where tid <> role_row.tenant_id)) then
    raise exception using errcode = '22023', message = 'Role is unavailable for the selected companies';
  end if;
  if role_row.tenant_id is not null and exists (
    select 1 from public.access_role_permissions
    where role_id = role_row.id and allowed and data_scope = 'group'
  ) then
    raise exception using errcode = '22023', message = 'Company-scoped roles cannot grant group-wide access';
  end if;
  -- Admin powers (managing users or roles) are granted and changed only by a
  -- Super Admin: a Company Admin cannot create or alter another admin.
  if not public.crm_is_super_admin(_actor_id) and (
    exists (
      select 1 from public.access_role_permissions
      where role_id = role_row.id and allowed and public.crm_is_admin_grant(permission_key)
    )
    or public.crm_holds_admin_grant(_target_user_id)
  ) then
    raise exception using errcode = '42501', message = 'Only a Super Admin can grant or change administrator access';
  end if;
  if exists (
    select 1 from public.tenant_memberships old_membership
    join public.access_roles old_role on old_role.id = old_membership.access_role_id
    where old_membership.user_id = _target_user_id and old_membership.status = 'active'
      and old_role.role_key = 'super_admin' and old_role.is_active
  ) and role_row.role_key <> 'super_admin' and not exists (
    select 1 from public.tenant_memberships other_membership
    join public.access_roles other_role on other_role.id = other_membership.access_role_id
    where other_membership.user_id <> _target_user_id and other_membership.status = 'active'
      and other_role.role_key = 'super_admin' and other_role.is_active
  ) and not exists (
    select 1 from public.sales other_admin
    where other_admin.user_id <> _target_user_id and other_admin.administrator
      and not coalesce(other_admin.disabled, false) and other_admin.status = 'active'
  ) then
    raise exception using errcode = '42501', message = 'Cannot remove the last active Super Admin';
  end if;
  if role_row.role_key = 'super_admin' and not exists (
    select 1 from public.tenant_memberships actor_membership
    join public.access_roles actor_role on actor_role.id = actor_membership.access_role_id
    where actor_membership.user_id = _actor_id and actor_membership.status = 'active'
      and actor_role.role_key = 'super_admin' and actor_role.is_active
  ) then
    raise exception using errcode = '42501', message = 'Only an active Super Admin may assign that role';
  end if;
  for role_permission in
    select permission_key, data_scope from public.access_role_permissions where role_id = role_row.id and allowed
  loop
    foreach tenant_loop in array _tenant_ids loop
      if not public.crm_has_permission(_actor_id, role_permission.permission_key, tenant_loop) then
        raise exception using errcode = '42501', message = 'Cannot assign permissions the actor does not hold';
      end if;
      actor_scope := public.crm_permission_scope(_actor_id, role_permission.permission_key, tenant_loop);
      if coalesce((scope_rank->>role_permission.data_scope)::integer, 0) > coalesce((scope_rank->>actor_scope)::integer, 0) then
        raise exception using errcode = '42501', message = 'Cannot assign a broader data scope';
      end if;
    end loop;
  end loop;

  update public.tenant_memberships set status = 'ended', is_default = false
    where user_id = _target_user_id and status = 'active' and not (tenant_id = any(_tenant_ids));
  insert into public.tenant_memberships (user_id, tenant_id, access_role_id, status, is_default, effective_from)
  select _target_user_id, tid, _access_role_id, 'active', tid = _default_tenant_id, now()
  from unnest(_tenant_ids) tid
  on conflict (user_id, tenant_id) do update set
    access_role_id = excluded.access_role_id,
    status = 'active',
    is_default = excluded.is_default,
    effective_from = now();

  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (_actor_id, _target_user_id, _default_tenant_id, 'user.access.updated',
    jsonb_build_object('role_id', _access_role_id, 'tenant_ids', to_jsonb(_tenant_ids), 'default_tenant_id', _default_tenant_id));
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.crm_save_user_permission_override(_actor_id uuid, _user_id uuid, _tenant_id bigint, _permission_key text, _effect text, _data_scope text, _reason text, _expires_at timestamp with time zone)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  saved_id bigint;
  actor_scope text;
  scope_rank jsonb := '{"own":1,"team":2,"department":3,"tenant":4,"group":5}'::jsonb;
begin
  if auth.role() <> 'service_role' or _actor_id = _user_id
    or not public.crm_has_permission(_actor_id, 'users.manage', _tenant_id) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _effect not in ('allow','deny')
    or _data_scope not in ('own','team','department','tenant','group')
    or length(trim(_reason)) < 5 then
    raise exception using errcode = '22023', message = 'Invalid override';
  end if;
  if _data_scope in ('own','team','department') and not public.crm_record_scoped_module(_permission_key) then
    raise exception using errcode = '22023', message = 'Own, team and department scopes apply only to contacts, deals, leads, projects, tasks, daily reports and their notes';
  end if;
  if _tenant_id is not null and _data_scope = 'group' then
    raise exception using errcode = '22023', message = 'A company-scoped override cannot grant group-wide access';
  end if;
  if not exists (select 1 from public.access_permissions where permission_key = _permission_key) then
    raise exception using errcode = '22023', message = 'Unknown permission';
  end if;
  if exists (select 1 from public.sales where user_id = _user_id and administrator)
    or exists (
      select 1 from public.tenant_memberships target_membership
      join public.access_roles target_role on target_role.id = target_membership.access_role_id
      where target_membership.user_id = _user_id and target_membership.status = 'active'
        and target_role.role_key = 'super_admin' and target_role.is_active
    ) then
    raise exception using errcode = '42501', message = 'Group administrator permissions cannot be overridden';
  end if;
  if not public.crm_is_super_admin(_actor_id) and (
    (_effect = 'allow' and public.crm_is_admin_grant(_permission_key))
    or public.crm_holds_admin_grant(_user_id)
  ) then
    raise exception using errcode = '42501', message = 'Only a Super Admin can grant or change administrator access';
  end if;
  if _effect = 'allow' then
    if not public.crm_has_permission(_actor_id, _permission_key, _tenant_id) then
      raise exception using errcode = '42501', message = 'Cannot grant a permission the actor does not hold';
    end if;
    actor_scope := public.crm_permission_scope(_actor_id, _permission_key, _tenant_id);
    if coalesce((scope_rank->>_data_scope)::integer, 0) > coalesce((scope_rank->>actor_scope)::integer, 0) then
      raise exception using errcode = '42501', message = 'Cannot grant a broader data scope';
    end if;
  end if;
  if _tenant_id is not null then
    insert into public.user_permission_overrides
      (user_id, tenant_id, permission_key, effect, data_scope, reason, expires_at, granted_by)
    values (_user_id, _tenant_id, _permission_key, _effect, _data_scope, trim(_reason), _expires_at, _actor_id)
    on conflict (user_id, tenant_id, permission_key) where tenant_id is not null
    do update set effect = excluded.effect, data_scope = excluded.data_scope,
      reason = excluded.reason, expires_at = excluded.expires_at, granted_by = excluded.granted_by
    returning id into saved_id;
  else
    insert into public.user_permission_overrides
      (user_id, tenant_id, permission_key, effect, data_scope, reason, expires_at, granted_by)
    values (_user_id, null, _permission_key, _effect, _data_scope, trim(_reason), _expires_at, _actor_id)
    on conflict (user_id, permission_key) where tenant_id is null
    do update set effect = excluded.effect, data_scope = excluded.data_scope,
      reason = excluded.reason, expires_at = excluded.expires_at, granted_by = excluded.granted_by
    returning id into saved_id;
  end if;
  insert into public.user_access_audit_events(actor_user_id,target_user_id,tenant_id,action,details)
  values (_actor_id,_user_id,_tenant_id,'user.override.' || _effect,
    jsonb_build_object('permission_key',_permission_key,'data_scope',_data_scope,'reason',trim(_reason),'expires_at',_expires_at));
  return saved_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.crm_save_access_role(_actor_id uuid, _role_id bigint, _tenant_id bigint, _role_key text, _label text, _description text, _permissions jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  saved_role_id bigint;
  grant_item jsonb;
  permission_key text;
  requested_scope text;
  actor_scope text;
  scope_rank jsonb := '{"own":1,"team":2,"department":3,"tenant":4,"group":5}'::jsonb;
  existing_role public.access_roles%rowtype;
begin
  if auth.role() <> 'service_role' or not public.crm_has_permission(_actor_id, 'roles.manage', _tenant_id) then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  if _tenant_id is null then
    raise exception using errcode = '22023', message = 'Custom roles must belong to one operating company';
  end if;
  if jsonb_typeof(_permissions) <> 'array' then
    raise exception using errcode = '22023', message = 'Permissions must be an array';
  end if;

  if _role_id is null then
    insert into public.access_roles (role_key, label, description, tenant_id, is_system, created_by)
    values (_role_key, _label, coalesce(_description, ''), _tenant_id, false, _actor_id)
    returning id into saved_role_id;
  else
    select * into existing_role from public.access_roles where id = _role_id for update;
    if not found or existing_role.is_system or existing_role.tenant_id is distinct from _tenant_id then
      raise exception using errcode = '42501', message = 'System roles and roles from another company cannot be changed';
    end if;
    update public.access_roles set label = _label, description = coalesce(_description, ''), updated_at = now()
      where id = _role_id returning id into saved_role_id;
  end if;

  for grant_item in select value from jsonb_array_elements(_permissions)
  loop
    permission_key := grant_item->>'permission_key';
    requested_scope := grant_item->>'data_scope';
    if not exists (select 1 from public.access_permissions p where p.permission_key = grant_item->>'permission_key') then
      raise exception using errcode = '22023', message = 'Unknown permission';
    end if;
    if coalesce((grant_item->>'allowed')::boolean, false) then
      if requested_scope not in ('own','team','department','tenant','group') then
        raise exception using errcode = '22023', message = 'Unknown data scope';
      end if;
      if requested_scope in ('own','team','department') and not public.crm_record_scoped_module(permission_key) then
        raise exception using errcode = '22023', message = 'Own, team and department scopes apply only to contacts, deals, leads, projects, tasks, daily reports and their notes';
      end if;
      if _tenant_id is not null and requested_scope = 'group' then
        raise exception using errcode = '22023', message = 'A company-scoped role cannot grant group-wide access';
      end if;
      if public.crm_is_admin_grant(permission_key) and not public.crm_is_super_admin(_actor_id) then
        raise exception using errcode = '42501', message = 'Only a Super Admin can create roles that manage users or roles';
      end if;
      if not public.crm_has_permission(_actor_id, permission_key, _tenant_id) then
        raise exception using errcode = '42501', message = 'Cannot grant a permission the actor does not hold';
      end if;
      actor_scope := public.crm_permission_scope(_actor_id, permission_key, _tenant_id);
      if coalesce((scope_rank->>requested_scope)::integer, 0) > coalesce((scope_rank->>actor_scope)::integer, 0) then
        raise exception using errcode = '42501', message = 'Cannot grant a broader data scope';
      end if;
    end if;
  end loop;

  delete from public.access_role_permissions where role_id = saved_role_id;
  insert into public.access_role_permissions (role_id, permission_key, allowed, data_scope, updated_by)
  select saved_role_id, x->>'permission_key', coalesce((x->>'allowed')::boolean, false), x->>'data_scope', _actor_id
  from jsonb_array_elements(_permissions) x;
  insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
  values (_actor_id, _tenant_id, 'role.permissions.updated', jsonb_build_object('role_id', saved_role_id, 'role_key', _role_key));
  return saved_role_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.handle_update_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Keep the CRM profile name when the login has no name in its metadata.
  -- The previous version fell back to 'Pending' on every auth.users update
  -- (each sign-in is one), overwriting names set in the CRM.
  update public.sales
  set
    first_name = coalesce(new.raw_user_meta_data ->> 'first_name', new.raw_user_meta_data -> 'custom_claims' ->> 'first_name', public.sales.first_name),
    last_name = coalesce(new.raw_user_meta_data ->> 'last_name', new.raw_user_meta_data -> 'custom_claims' ->> 'last_name', public.sales.last_name),
    email = new.email
  where user_id = new.id;

  return new;
end;
$function$;

-- What a person can actually do, per company, for an admin who manages them.
-- Built on crm_has_permission / crm_permission_scope, so it always matches
-- what the database enforces. Only companies the admin manages are returned.
create or replace function public.crm_user_effective_access(_actor_id uuid, _user_id uuid)
returns table (tenant_id bigint, permission_key text, data_scope text, source text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Permission denied';
  end if;
  return query
  with managed as (
    select distinct m.tenant_id
    from public.tenant_memberships m
    where m.user_id = _user_id and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
      and public.crm_has_permission(_actor_id, 'users.manage', m.tenant_id)
  )
  select
    managed.tenant_id,
    p.permission_key,
    public.crm_permission_scope(_user_id, p.permission_key, managed.tenant_id),
    case
      when exists (select 1 from public.sales s where s.user_id = _user_id and s.administrator) then 'administrator'
      when exists (
        select 1 from public.user_permission_overrides o
        where o.user_id = _user_id and o.permission_key = p.permission_key and o.effect = 'allow'
          and (o.tenant_id is null or o.tenant_id = managed.tenant_id)
          and (o.expires_at is null or o.expires_at > now())
      ) then 'exception'
      else 'role'
    end
  from managed
  cross join public.access_permissions p
  where public.crm_has_permission(_user_id, p.permission_key, managed.tenant_id)
  order by managed.tenant_id, p.permission_key;
end;
$$;

revoke all on function public.crm_user_effective_access(uuid, uuid) from public, anon, authenticated;
grant execute on function public.crm_user_effective_access(uuid, uuid) to service_role;
