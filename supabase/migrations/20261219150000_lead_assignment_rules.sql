-- Lead assignment rules (Zoho-style): per company, a lead that arrives without
-- an owner goes to the next person of the matching rule, in turn.
--
-- * A rule has a company, an optional lead source (empty = any source) and a
--   list of people who take turns. Rules for a specific source win over
--   "any source"; then the lowest position wins.
-- * Only people who can work leads in that company (leads.edit through their
--   role or an exception, active account, live membership) can be in a rule,
--   and they are skipped automatically when they lose that access later.
-- * Rules are managed by people who can edit every lead of the company
--   (leads.edit at company or group scope) or hold leads.manage.
-- * A lead created with an owner keeps it. A lead created without an owner and
--   with no matching rule falls back to its creator, as before.
-- * The new owner gets a notification that links to the lead.

-- ---------------------------------------------------------------------------
-- Who may manage rules / who may receive leads
-- ---------------------------------------------------------------------------

create or replace function public.crm_can_manage_lead_rules(_tenant_id bigint)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null or _tenant_id is null then
    return false;
  end if;
  return public.crm_has_permission(caller, 'leads.manage', _tenant_id)
      or coalesce(public.crm_permission_scope(caller, 'leads.edit', _tenant_id), '') in ('tenant', 'group');
end;
$$;

revoke all on function public.crm_can_manage_lead_rules(bigint) from public, anon;
grant execute on function public.crm_can_manage_lead_rules(bigint) to authenticated, service_role;

-- Whether a person can take leads in a company. Internal: it answers for any
-- user, so it is not callable by signed-in users directly.
create or replace function public.crm_lead_assignee_ok(_user_id uuid, _tenant_id bigint)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  override_effect text;
begin
  if _user_id is null or _tenant_id is null then
    return false;
  end if;
  if not exists (
    select 1 from public.sales s
    where s.user_id = _user_id
      and not coalesce(s.disabled, false)
      and coalesce(s.status, 'active') = 'active'
      and s.deleted_at is null
  ) then
    return false;
  end if;
  if not exists (
    select 1 from public.tenant_memberships m
    where m.user_id = _user_id and m.tenant_id = _tenant_id and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
  ) then
    return false;
  end if;
  if exists (select 1 from public.sales s where s.user_id = _user_id and s.administrator) then
    return true;
  end if;

  select o.effect into override_effect
  from public.user_permission_overrides o
  where o.user_id = _user_id
    and o.permission_key = 'leads.edit'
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
      and m.tenant_id = _tenant_id
      and m.status = 'active'
      and public.crm_membership_live(m.effective_from, m.effective_to)
      and rp.permission_key = 'leads.edit'
      and rp.allowed
  );
end;
$$;

revoke all on function public.crm_lead_assignee_ok(uuid, bigint) from public, anon, authenticated;
grant execute on function public.crm_lead_assignee_ok(uuid, bigint) to service_role;

-- People a rule manager may put in a rule.
create or replace function public.crm_lead_rule_candidates(_tenant_id bigint)
returns table (user_id uuid, first_name text, last_name text, email text, role_label text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.crm_can_manage_lead_rules(_tenant_id) then
    raise exception 'Only people who manage this company''s leads can see who may receive them'
      using errcode = '42501';
  end if;
  return query
    select m.user_id, s.first_name, s.last_name, s.email::text, r.label
    from public.tenant_memberships m
    join public.sales s on s.user_id = m.user_id
    left join public.access_roles r on r.id = m.access_role_id
    where m.tenant_id = _tenant_id
      and public.crm_lead_assignee_ok(m.user_id, _tenant_id)
    order by s.first_name, s.last_name;
end;
$$;

revoke all on function public.crm_lead_rule_candidates(bigint) from public, anon;
grant execute on function public.crm_lead_rule_candidates(bigint) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------

create table if not exists public.lead_assignment_rules (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  source text check (source is null or source ~ '^[a-z0-9_]{1,40}$'),
  assignee_user_ids uuid[] not null
    check (cardinality(assignee_user_ids) between 1 and 50),
  is_active boolean not null default true,
  position integer not null default 0,
  next_index integer not null default 0 check (next_index >= 0),
  last_assigned_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lead_assignment_rules_tenant_idx
  on public.lead_assignment_rules (tenant_id, is_active, position, id);

alter table public.lead_assignment_rules enable row level security;
revoke all on public.lead_assignment_rules from public, anon, authenticated;
grant select, insert, update, delete on public.lead_assignment_rules to authenticated;
grant all on public.lead_assignment_rules to service_role;

drop policy if exists lead_assignment_rules_read on public.lead_assignment_rules;
create policy lead_assignment_rules_read on public.lead_assignment_rules
  for select to authenticated using (public.crm_can_manage_lead_rules(tenant_id));
drop policy if exists lead_assignment_rules_insert on public.lead_assignment_rules;
create policy lead_assignment_rules_insert on public.lead_assignment_rules
  for insert to authenticated with check (public.crm_can_manage_lead_rules(tenant_id));
drop policy if exists lead_assignment_rules_update on public.lead_assignment_rules;
create policy lead_assignment_rules_update on public.lead_assignment_rules
  for update to authenticated
  using (public.crm_can_manage_lead_rules(tenant_id))
  with check (public.crm_can_manage_lead_rules(tenant_id));
drop policy if exists lead_assignment_rules_delete on public.lead_assignment_rules;
create policy lead_assignment_rules_delete on public.lead_assignment_rules
  for delete to authenticated using (public.crm_can_manage_lead_rules(tenant_id));

-- Tidy and validate what managers write; the turn pointer and history columns
-- are kept by the database.
create or replace function public.crm_lead_rules_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pool uuid[];
  bad uuid;
begin
  new.name := btrim(new.name);
  new.source := nullif(lower(btrim(coalesce(new.source, ''))), '');
  select coalesce(array_agg(u order by first_seen), '{}'::uuid[]) into pool
  from (
    select u, min(ord) as first_seen
    from unnest(new.assignee_user_ids) with ordinality as t(u, ord)
    where u is not null
    group by u
  ) d;
  new.assignee_user_ids := pool;
  if cardinality(pool) = 0 then
    raise exception 'Add at least one person to the rule' using errcode = '22023';
  end if;

  -- The assignment trigger on leads moves the turn pointer: that update runs
  -- nested inside the lead insert, never directly from a client.
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    new.tenant_id := old.tenant_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.last_assigned_at := old.last_assigned_at;
    new.next_index := case when new.assignee_user_ids = old.assignee_user_ids
                           then old.next_index else 0 end;
    -- Only re-check people added by this change.
    select u into bad from unnest(pool) u
    where not (u = any(old.assignee_user_ids))
      and not public.crm_lead_assignee_ok(u, new.tenant_id)
    limit 1;
  else
    new.created_by := auth.uid();
    new.created_at := now();
    new.last_assigned_at := null;
    new.next_index := 0;
    select u into bad from unnest(pool) u
    where not public.crm_lead_assignee_ok(u, new.tenant_id)
    limit 1;
  end if;
  if bad is not null then
    raise exception 'Someone in this rule cannot work leads in this company'
      using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.crm_lead_rules_guard() from public, anon, authenticated;

drop trigger if exists crm_lead_rules_guard on public.lead_assignment_rules;
create trigger crm_lead_rules_guard
  before insert or update on public.lead_assignment_rules
  for each row execute function public.crm_lead_rules_guard();

-- ---------------------------------------------------------------------------
-- Assigning
-- ---------------------------------------------------------------------------

create or replace function public.crm_leads_assign_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rule record;
  n int;
  i int;
  idx int;
  candidate uuid;
  candidate_sale bigint;
begin
  if new.owner_id is not null then
    return new;
  end if;

  for rule in
    select r.* from public.lead_assignment_rules r
    where r.tenant_id = new.tenant_id
      and r.is_active
      and (r.source is null or r.source = lower(coalesce(new.source, '')))
    order by (r.source is null), r.position, r.id
    for update
  loop
    n := cardinality(rule.assignee_user_ids);
    for i in 0 .. n - 1 loop
      idx := (rule.next_index + i) % n;
      candidate := rule.assignee_user_ids[idx + 1];
      if public.crm_lead_assignee_ok(candidate, new.tenant_id) then
        select s.id into candidate_sale from public.sales s where s.user_id = candidate;
        if candidate_sale is not null then
          update public.lead_assignment_rules
             set next_index = (idx + 1) % n, last_assigned_at = now()
           where id = rule.id;
          new.owner_id := candidate_sale;
          new.source_meta := coalesce(new.source_meta, '{}'::jsonb)
            || jsonb_build_object('assignment_rule_id', rule.id, 'assignment_rule', rule.name);
          return new;
        end if;
      end if;
    end loop;
  end loop;

  -- No rule could place it: the creator owns it, as before rules existed.
  if auth.uid() is not null then
    select s.id into new.owner_id from public.sales s where s.user_id = auth.uid();
  end if;
  return new;
end;
$$;

revoke all on function public.crm_leads_assign_owner() from public, anon, authenticated;

drop trigger if exists crm_leads_assign_owner on public.leads;
create trigger crm_leads_assign_owner
  before insert on public.leads
  for each row execute function public.crm_leads_assign_owner();

create or replace function public.crm_leads_notify_rule_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_user uuid;
begin
  if not (coalesce(new.source_meta, '{}'::jsonb) ? 'assignment_rule_id') then
    return new;
  end if;
  select s.user_id into owner_user from public.sales s where s.id = new.owner_id;
  if owner_user is null or owner_user = auth.uid() then
    return new;
  end if;
  insert into public.user_notifications (tenant_id, user_id, notification_type, title, body, payload)
  values (new.tenant_id, owner_user, 'lead_assigned', 'New lead assigned to you',
          left(coalesce(nullif(new.title, ''), 'New lead'), 200),
          jsonb_build_object('lead_id', new.id, 'rule_id', new.source_meta -> 'assignment_rule_id'));
  return new;
end;
$$;

revoke all on function public.crm_leads_notify_rule_owner() from public, anon, authenticated;

drop trigger if exists crm_leads_notify_rule_owner on public.leads;
create trigger crm_leads_notify_rule_owner
  after insert on public.leads
  for each row execute function public.crm_leads_notify_rule_owner();

-- Whether a new lead of this company and source would be placed by a rule,
-- for the "assign automatically" option on the Add lead form. Gives the rule's
-- name only to people who may add leads there.
create or replace function public.crm_lead_rule_for(_tenant_id bigint, _source text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rule_name text;
begin
  if auth.uid() is null or not public.crm_has_permission(auth.uid(), 'leads.create', _tenant_id) then
    return null;
  end if;
  select r.name into rule_name
  from public.lead_assignment_rules r
  where r.tenant_id = _tenant_id
    and r.is_active
    and (r.source is null or r.source = lower(coalesce(_source, '')))
    and exists (select 1 from unnest(r.assignee_user_ids) u
                where public.crm_lead_assignee_ok(u, _tenant_id))
  order by (r.source is null), r.position, r.id
  limit 1;
  return rule_name;
end;
$$;

revoke all on function public.crm_lead_rule_for(bigint, text) from public, anon;
grant execute on function public.crm_lead_rule_for(bigint, text) to authenticated, service_role;
