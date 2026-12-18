-- Record-level access: departments, reporting lines and own / team /
-- department data scopes enforced by row-level security.
--
-- access_role_permissions.data_scope and user_permission_overrides.data_scope
-- already accept own | team | department | tenant | group. Until now only
-- tenant and group were allowed, because no row policy enforced the narrower
-- scopes. This migration adds those policies as extra RESTRICTIVE policies
-- (combined with AND), so every existing permission check stays in place.

-- ---------------------------------------------------------------------------
-- 1. Organisation structure
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from public.departments) then
    raise exception 'departments is not empty; migrate its rows from organization_id to tenant_id first';
  end if;
end $$;

drop policy if exists departments_tenant_read on public.departments;
alter table public.departments drop constraint if exists departments_name_organization_id_key;
alter table public.departments drop constraint if exists departments_organization_id_fkey;
alter table public.departments drop column organization_id;
alter table public.departments
  add column tenant_id bigint not null references public.tenants(id) on update cascade on delete cascade,
  add column head_user_id uuid references auth.users(id) on delete set null,
  add column is_active boolean not null default true,
  add column updated_at timestamptz not null default now(),
  add constraint departments_name_not_blank check (length(trim(name)) between 2 and 80);
create unique index departments_tenant_name_key on public.departments (tenant_id, lower(name));

create policy departments_tenant_read on public.departments
  for select to authenticated
  using (public.crm_is_admin() or public.crm_is_tenant_member(tenant_id));

alter table public.tenant_memberships
  add column department_id bigint references public.departments(id) on delete set null,
  add column manager_user_id uuid references auth.users(id) on delete set null;
create index tenant_memberships_manager_idx on public.tenant_memberships (tenant_id, manager_user_id);
create index tenant_memberships_department_idx on public.tenant_memberships (tenant_id, department_id);

create or replace function public.crm_validate_reporting()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.department_id is not null and not exists (
    select 1 from public.departments d
    where d.id = new.department_id and d.tenant_id = new.tenant_id
  ) then
    raise exception using errcode = '22023', message = 'The department belongs to another company';
  end if;

  if new.manager_user_id is not null then
    if new.manager_user_id = new.user_id then
      raise exception using errcode = '22023', message = 'A person cannot report to themselves';
    end if;
    if not exists (
      select 1 from public.tenant_memberships m
      where m.user_id = new.manager_user_id and m.tenant_id = new.tenant_id and m.status = 'active'
    ) then
      raise exception using errcode = '22023', message = 'The manager must be an active member of the same company';
    end if;
    -- Walk up from the new manager; reaching this person would create a loop.
    if exists (
      with recursive chain(uid, depth) as (
        select new.manager_user_id, 1
        union all
        select m.manager_user_id, c.depth + 1
        from chain c
        join public.tenant_memberships m on m.user_id = c.uid and m.tenant_id = new.tenant_id
        where m.manager_user_id is not null and c.depth < 50
      )
      select 1 from chain where uid = new.user_id
    ) then
      raise exception using errcode = '22023', message = 'This reporting line would create a loop';
    end if;
  end if;
  return new;
end;
$$;

create trigger tenant_memberships_validate_reporting
  before insert or update of department_id, manager_user_id, tenant_id on public.tenant_memberships
  for each row execute function public.crm_validate_reporting();

-- ---------------------------------------------------------------------------
-- 2. Scope resolution
-- ---------------------------------------------------------------------------

create or replace function public.crm_scope_rank(_scope text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case _scope
    when 'own' then 1 when 'team' then 2 when 'department' then 3
    when 'tenant' then 4 when 'group' then 5 else 0 end;
$$;

-- Modules whose rows carry an owner, so own / team / department can be enforced.
create or replace function public.crm_record_scoped_module(_permission_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select split_part(_permission_key, '.', 1) in (
    'contacts', 'contact_notes', 'deals', 'deal_notes', 'leads',
    'projects', 'tasks', 'daily_reports'
  );
$$;

-- The widest data scope the user holds for a permission in a company, or null
-- when the permission is not held. Same precedence as crm_has_permission:
-- the newest company-specific override, then the newest global override
-- (a deny removes access), then the roles of active memberships.
create or replace function public.crm_permission_scope(
  _user_id uuid,
  _permission_key text,
  _tenant_id bigint default null
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    and ((_tenant_id is null and rp.data_scope = 'group')
      or (_tenant_id is not null and (m.tenant_id = _tenant_id or rp.data_scope = 'group')))
    and rp.permission_key = _permission_key
    and rp.allowed
  order by public.crm_scope_rank(rp.data_scope) desc
  limit 1;
  return permission_scope;
end;
$$;

-- The people whose records a scope covers in a company. Null means the scope
-- is not limited by ownership (tenant or group).
create or replace function public.crm_scope_user_ids(
  _user_id uuid,
  _tenant_id bigint,
  _scope text
)
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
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
      and m.department_id in (
        select own_m.department_id from public.tenant_memberships own_m
        where own_m.user_id = _user_id and own_m.tenant_id = _tenant_id and own_m.department_id is not null
        union
        select d.id from public.departments d
        where d.tenant_id = _tenant_id and d.head_user_id = _user_id and d.is_active
      )
  );
end;
$$;

create or replace function public.crm_sale_uid(_sale_id bigint)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id from public.sales s where s.id = _sale_id;
$$;

-- Row check used by the scope policies: the caller holds one of the
-- permissions and the record's owners fall inside the widest scope held.
-- Records without an owner are visible to department scope and wider, so
-- managers can pick up unassigned work.
create or replace function public.crm_can_access_record(
  _permission_keys text[],
  _tenant_id bigint,
  _owner_ids uuid[]
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  best text;
  candidate text;
  key text;
  owners uuid[] := array_remove(_owner_ids, null);
begin
  if auth.role() = 'service_role' then
    return true;
  end if;
  if caller is null then
    return false;
  end if;
  foreach key in array _permission_keys loop
    candidate := public.crm_permission_scope(caller, key, _tenant_id);
    if public.crm_scope_rank(candidate) > public.crm_scope_rank(best) then
      best := candidate;
    end if;
  end loop;
  if best is null then
    return false;
  end if;
  if best in ('tenant', 'group') then
    return true;
  end if;
  if owners is null or cardinality(owners) = 0 then
    return best = 'department';
  end if;
  return owners && public.crm_scope_user_ids(caller, _tenant_id, best);
end;
$$;

-- Permissions of the signed-in user per company, with the widest scope held.
drop function if exists public.crm_my_permissions();
create function public.crm_my_permissions()
returns table (tenant_id bigint, permission_key text, data_scope text)
language sql
stable
security definer
set search_path = ''
as $$
  with scopes as (
    select t.id as tenant_id from public.tenants t where t.active
    union all
    select null::bigint
  )
  select s.tenant_id, p.permission_key, x.scope
  from scopes s
  cross join public.access_permissions p
  cross join lateral (
    select public.crm_permission_scope(auth.uid(), p.permission_key, s.tenant_id) as scope
  ) x
  where auth.uid() is not null and x.scope is not null;
$$;

-- ---------------------------------------------------------------------------
-- 3. Owners and scope policies
-- ---------------------------------------------------------------------------

-- contacts, deals and tasks already default sales_id and leads default
-- created_by through existing triggers; projects record their creator here.
create or replace function public.crm_projects_set_creator()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.created_by is null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger crm_projects_set_creator
  before insert on public.projects
  for each row execute function public.crm_projects_set_creator();

-- contacts: owner is the account manager (sales_id).
create policy crm_scope_contacts_select on public.contacts as restrictive for select to authenticated
  using (public.crm_can_access_record(array['contacts.list','contacts.show','contacts.view'], tenant_id, array[public.crm_sale_uid(sales_id)]));
create policy crm_scope_contacts_insert on public.contacts as restrictive for insert to authenticated
  with check (public.crm_can_access_record(array['contacts.create'], tenant_id, array[public.crm_sale_uid(sales_id)]));
create policy crm_scope_contacts_update on public.contacts as restrictive for update to authenticated
  using (public.crm_can_access_record(array['contacts.edit'], tenant_id, array[public.crm_sale_uid(sales_id)]))
  with check (public.crm_can_access_record(array['contacts.edit'], tenant_id, array[public.crm_sale_uid(sales_id)]));
create policy crm_scope_contacts_delete on public.contacts as restrictive for delete to authenticated
  using (public.crm_can_access_record(array['contacts.delete'], tenant_id, array[public.crm_sale_uid(sales_id)]));

-- deals: account manager and deal owner.
create policy crm_scope_deals_select on public.deals as restrictive for select to authenticated
  using (public.crm_can_access_record(array['deals.list','deals.show','deals.view'], tenant_id, array[public.crm_sale_uid(sales_id), public.crm_sale_uid(owner_id)]));
create policy crm_scope_deals_insert on public.deals as restrictive for insert to authenticated
  with check (public.crm_can_access_record(array['deals.create'], tenant_id, array[public.crm_sale_uid(sales_id), public.crm_sale_uid(owner_id)]));
create policy crm_scope_deals_update on public.deals as restrictive for update to authenticated
  using (public.crm_can_access_record(array['deals.edit'], tenant_id, array[public.crm_sale_uid(sales_id), public.crm_sale_uid(owner_id)]))
  with check (public.crm_can_access_record(array['deals.edit'], tenant_id, array[public.crm_sale_uid(sales_id), public.crm_sale_uid(owner_id)]));
create policy crm_scope_deals_delete on public.deals as restrictive for delete to authenticated
  using (public.crm_can_access_record(array['deals.delete'], tenant_id, array[public.crm_sale_uid(sales_id), public.crm_sale_uid(owner_id)]));

-- leads: assigned owner and creator.
create policy crm_scope_leads_select on public.leads as restrictive for select to authenticated
  using (public.crm_can_access_record(array['leads.list','leads.show','leads.view'], tenant_id, array[public.crm_sale_uid(owner_id), created_by]));
create policy crm_scope_leads_insert on public.leads as restrictive for insert to authenticated
  with check (public.crm_can_access_record(array['leads.create'], tenant_id, array[public.crm_sale_uid(owner_id), coalesce(created_by, auth.uid())]));
create policy crm_scope_leads_update on public.leads as restrictive for update to authenticated
  using (public.crm_can_access_record(array['leads.edit'], tenant_id, array[public.crm_sale_uid(owner_id), created_by]))
  with check (public.crm_can_access_record(array['leads.edit'], tenant_id, array[public.crm_sale_uid(owner_id), created_by]));
create policy crm_scope_leads_delete on public.leads as restrictive for delete to authenticated
  using (public.crm_can_access_record(array['leads.delete'], tenant_id, array[public.crm_sale_uid(owner_id), created_by]));

-- projects: creator, site engineer and project members.
create or replace function public.crm_project_owner_ids(_project_id bigint, _created_by uuid, _engineer_id bigint)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select array[_created_by, public.crm_sale_uid(_engineer_id)]
    || coalesce((select array_agg(pm.user_id) from public.project_members pm where pm.project_id = _project_id::text), array[]::uuid[]);
$$;

create policy crm_scope_projects_select on public.projects as restrictive for select to authenticated
  using (public.crm_can_access_record(array['projects.list','projects.show','projects.view'], tenant_id, public.crm_project_owner_ids(id, created_by, engineer_id)));
create policy crm_scope_projects_insert on public.projects as restrictive for insert to authenticated
  with check (public.crm_can_access_record(array['projects.create'], tenant_id, array[coalesce(created_by, auth.uid()), public.crm_sale_uid(engineer_id)]));
create policy crm_scope_projects_update on public.projects as restrictive for update to authenticated
  using (public.crm_can_access_record(array['projects.edit'], tenant_id, public.crm_project_owner_ids(id, created_by, engineer_id)))
  with check (public.crm_can_access_record(array['projects.edit'], tenant_id, public.crm_project_owner_ids(id, created_by, engineer_id)));
create policy crm_scope_projects_delete on public.projects as restrictive for delete to authenticated
  using (public.crm_can_access_record(array['projects.delete'], tenant_id, public.crm_project_owner_ids(id, created_by, engineer_id)));

-- tasks: the person the task belongs to (extended with assigner and
-- reviewer when task assignment ships).
create policy crm_scope_tasks_select on public.tasks as restrictive for select to authenticated
  using (public.crm_can_access_record(array['tasks.list','tasks.show','tasks.view'], tenant_id, array[public.crm_sale_uid(sales_id)]));
create policy crm_scope_tasks_insert on public.tasks as restrictive for insert to authenticated
  with check (public.crm_can_access_record(array['tasks.create'], tenant_id, array[public.crm_sale_uid(sales_id)]));
create policy crm_scope_tasks_update on public.tasks as restrictive for update to authenticated
  using (public.crm_can_access_record(array['tasks.edit'], tenant_id, array[public.crm_sale_uid(sales_id)]))
  with check (public.crm_can_access_record(array['tasks.edit'], tenant_id, array[public.crm_sale_uid(sales_id)]));
create policy crm_scope_tasks_delete on public.tasks as restrictive for delete to authenticated
  using (public.crm_can_access_record(array['tasks.delete'], tenant_id, array[public.crm_sale_uid(sales_id)]));

-- daily reports: the author always sees their own report.
create policy crm_scope_daily_reports_select on public.daily_reports as restrictive for select to authenticated
  using (user_id = (select auth.uid())
    or public.crm_can_access_record(array['daily_reports.list','daily_reports.show','daily_reports.view'], tenant_id, array[user_id]));

-- notes follow the record they belong to, plus their author.
create policy crm_scope_contact_notes_select on public.contact_notes as restrictive for select to authenticated
  using (public.crm_can_access_record(array['contact_notes.list','contact_notes.show','contact_notes.view'], tenant_id,
    array[public.crm_sale_uid(sales_id), (select public.crm_sale_uid(c.sales_id) from public.contacts c where c.id = contact_notes.contact_id)]));
create policy crm_scope_contact_notes_update on public.contact_notes as restrictive for update to authenticated
  using (public.crm_can_access_record(array['contact_notes.edit'], tenant_id,
    array[public.crm_sale_uid(sales_id), (select public.crm_sale_uid(c.sales_id) from public.contacts c where c.id = contact_notes.contact_id)]));
create policy crm_scope_contact_notes_delete on public.contact_notes as restrictive for delete to authenticated
  using (public.crm_can_access_record(array['contact_notes.delete'], tenant_id,
    array[public.crm_sale_uid(sales_id), (select public.crm_sale_uid(c.sales_id) from public.contacts c where c.id = contact_notes.contact_id)]));

create policy crm_scope_deal_notes_select on public.deal_notes as restrictive for select to authenticated
  using (public.crm_can_access_record(array['deal_notes.list','deal_notes.show','deal_notes.view'], tenant_id,
    array[public.crm_sale_uid(sales_id)] || coalesce((select array[public.crm_sale_uid(d.sales_id), public.crm_sale_uid(d.owner_id)] from public.deals d where d.id = deal_notes.deal_id), array[]::uuid[])));
create policy crm_scope_deal_notes_update on public.deal_notes as restrictive for update to authenticated
  using (public.crm_can_access_record(array['deal_notes.edit'], tenant_id,
    array[public.crm_sale_uid(sales_id)] || coalesce((select array[public.crm_sale_uid(d.sales_id), public.crm_sale_uid(d.owner_id)] from public.deals d where d.id = deal_notes.deal_id), array[]::uuid[])));
create policy crm_scope_deal_notes_delete on public.deal_notes as restrictive for delete to authenticated
  using (public.crm_can_access_record(array['deal_notes.delete'], tenant_id,
    array[public.crm_sale_uid(sales_id)] || coalesce((select array[public.crm_sale_uid(d.sales_id), public.crm_sale_uid(d.owner_id)] from public.deals d where d.id = deal_notes.deal_id), array[]::uuid[])));

create index if not exists contacts_sales_id_idx on public.contacts (sales_id);
create index if not exists deals_owner_id_idx on public.deals (owner_id);
create index if not exists leads_owner_id_idx on public.leads (owner_id);
create index if not exists tasks_sales_id_idx on public.tasks (sales_id);
create index if not exists project_members_project_idx on public.project_members (project_id);

-- ---------------------------------------------------------------------------
-- 4. Default scopes for the built-in roles (own + team visibility)
-- ---------------------------------------------------------------------------

update public.access_role_permissions rp
set data_scope = 'team', updated_at = now()
from public.access_roles r
where r.id = rp.role_id
  and r.tenant_id is null
  and r.role_key in ('sales', 'lead_gen', 'marketing', 'site_engineer', 'designer')
  and rp.data_scope = 'tenant'
  and public.crm_record_scoped_module(rp.permission_key);

update public.access_role_permissions rp
set data_scope = 'department', updated_at = now()
from public.access_roles r
where r.id = rp.role_id
  and r.tenant_id is null
  and r.role_key = 'company_manager'
  and rp.data_scope = 'tenant'
  and public.crm_record_scoped_module(rp.permission_key);

-- ---------------------------------------------------------------------------
-- 5. Organisation management and people pickers
-- ---------------------------------------------------------------------------

create or replace function public.crm_save_department(
  _tenant_id bigint,
  _department_id bigint,
  _name text,
  _head_user_id uuid,
  _is_active boolean default true
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  saved_id bigint;
begin
  if caller is null or not public.crm_has_permission(caller, 'users.manage', _tenant_id) then
    raise exception using errcode = '42501', message = 'You do not have permission to manage this company''s departments';
  end if;
  if _head_user_id is not null and not exists (
    select 1 from public.tenant_memberships m
    where m.user_id = _head_user_id and m.tenant_id = _tenant_id and m.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'The department head must be an active member of the company';
  end if;

  if _department_id is null then
    insert into public.departments (tenant_id, name, head_user_id, is_active)
    values (_tenant_id, trim(_name), _head_user_id, coalesce(_is_active, true))
    returning id into saved_id;
  else
    update public.departments
    set name = trim(_name), head_user_id = _head_user_id,
        is_active = coalesce(_is_active, true), updated_at = now()
    where id = _department_id and tenant_id = _tenant_id
    returning id into saved_id;
    if saved_id is null then
      raise exception using errcode = '22023', message = 'Department not found in this company';
    end if;
  end if;

  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (caller, _head_user_id, _tenant_id,
    case when _department_id is null then 'department.created' else 'department.updated' end,
    jsonb_build_object('department_id', saved_id, 'name', trim(_name), 'is_active', coalesce(_is_active, true)));
  return saved_id;
exception
  when unique_violation then
    raise exception using errcode = '23505', message = 'A department with this name already exists in the company';
end;
$$;

create or replace function public.crm_set_reporting(
  _tenant_id bigint,
  _user_id uuid,
  _department_id bigint,
  _manager_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null or not public.crm_has_permission(caller, 'users.manage', _tenant_id) then
    raise exception using errcode = '42501', message = 'You do not have permission to change reporting lines in this company';
  end if;
  update public.tenant_memberships
  set department_id = _department_id, manager_user_id = _manager_user_id
  where user_id = _user_id and tenant_id = _tenant_id;
  if not found then
    raise exception using errcode = '22023', message = 'This person is not a member of the company';
  end if;
  insert into public.user_access_audit_events (actor_user_id, target_user_id, tenant_id, action, details)
  values (caller, _user_id, _tenant_id, 'reporting.updated',
    jsonb_build_object('department_id', _department_id, 'manager_user_id', _manager_user_id));
end;
$$;

-- Active people of a company the caller may work with for a permission:
-- everyone for company scope, otherwise the people inside the caller's scope.
create or replace function public.crm_assignable_users(_tenant_id bigint, _permission_key text)
returns table (
  user_id uuid,
  sale_id bigint,
  first_name text,
  last_name text,
  email text,
  department_id bigint,
  department_name text,
  manager_user_id uuid,
  role_label text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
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
      and (members is null or m.user_id = any(members))
    order by s.first_name, s.last_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Allow own / team / department in roles and overrides for scoped modules
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 7. Grants and realtime
-- ---------------------------------------------------------------------------

revoke all on function public.crm_validate_reporting() from public, anon, authenticated;
revoke all on function public.crm_projects_set_creator() from public, anon, authenticated;
revoke all on function public.crm_permission_scope(uuid, text, bigint) from public, anon;
revoke all on function public.crm_scope_user_ids(uuid, bigint, text) from public, anon;
revoke all on function public.crm_sale_uid(bigint) from public, anon;
revoke all on function public.crm_can_access_record(text[], bigint, uuid[]) from public, anon;
revoke all on function public.crm_project_owner_ids(bigint, uuid, bigint) from public, anon;
revoke all on function public.crm_my_permissions() from public, anon;
revoke all on function public.crm_save_department(bigint, bigint, text, uuid, boolean) from public, anon;
revoke all on function public.crm_set_reporting(bigint, uuid, bigint, uuid) from public, anon;
revoke all on function public.crm_assignable_users(bigint, text) from public, anon;
grant execute on function public.crm_scope_rank(text) to authenticated;
grant execute on function public.crm_record_scoped_module(text) to authenticated;
grant execute on function public.crm_permission_scope(uuid, text, bigint) to authenticated, service_role;
grant execute on function public.crm_scope_user_ids(uuid, bigint, text) to authenticated, service_role;
grant execute on function public.crm_sale_uid(bigint) to authenticated, service_role;
grant execute on function public.crm_can_access_record(text[], bigint, uuid[]) to authenticated, service_role;
grant execute on function public.crm_project_owner_ids(bigint, uuid, bigint) to authenticated, service_role;
grant execute on function public.crm_my_permissions() to authenticated;
grant execute on function public.crm_save_department(bigint, bigint, text, uuid, boolean) to authenticated;
grant execute on function public.crm_set_reporting(bigint, uuid, bigint, uuid) to authenticated;
grant execute on function public.crm_assignable_users(bigint, text) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'departments'
  ) then
    alter publication supabase_realtime add table public.departments;
  end if;
end $$;
