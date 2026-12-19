-- Deal stage rules (Zoho "Blueprint"-style): per company, a deal can only enter
-- a stage once the details that stage needs are filled in, e.g. "Won" needs an
-- amount and a quotation. Enforced in the database on every way a deal's stage
-- can change (board drag, edit form, import, API).
--
-- * Required items come from a fixed list: amount, expected closing date,
--   client organisation, contact, description, reason, quotation.
-- * Rules are managed by people who edit every deal of the company (deals.edit
--   at company or group scope) or hold deals.manage.
-- * No rules means no change: deals move exactly as before.
-- * Existing deals are never touched; a rule applies when a deal next enters
--   that stage.

-- ---------------------------------------------------------------------------
-- Who may manage
-- ---------------------------------------------------------------------------

create or replace function public.crm_can_manage_deal_rules(_tenant_id bigint)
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
  return public.crm_has_permission(caller, 'deals.manage', _tenant_id)
      or coalesce(public.crm_permission_scope(caller, 'deals.edit', _tenant_id), '') in ('tenant', 'group');
end;
$$;

revoke all on function public.crm_can_manage_deal_rules(bigint) from public, anon;
grant execute on function public.crm_can_manage_deal_rules(bigint) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------

create table if not exists public.deal_stage_rules (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  to_stage text not null check (to_stage ~ '^[A-Za-z0-9_-]{1,40}$'),
  required_fields text[] not null
    check (cardinality(required_fields) between 1 and 7
       and required_fields <@ array['amount', 'expected_closing_date', 'company_id',
                                    'contact_ids', 'description', 'reason', 'quotation']),
  is_active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, to_stage)
);

alter table public.deal_stage_rules enable row level security;
revoke all on public.deal_stage_rules from public, anon, authenticated;
grant select, insert, update, delete on public.deal_stage_rules to authenticated;
grant all on public.deal_stage_rules to service_role;

drop policy if exists deal_stage_rules_read on public.deal_stage_rules;
create policy deal_stage_rules_read on public.deal_stage_rules
  for select to authenticated using (public.crm_can_manage_deal_rules(tenant_id));
drop policy if exists deal_stage_rules_insert on public.deal_stage_rules;
create policy deal_stage_rules_insert on public.deal_stage_rules
  for insert to authenticated with check (public.crm_can_manage_deal_rules(tenant_id));
drop policy if exists deal_stage_rules_update on public.deal_stage_rules;
create policy deal_stage_rules_update on public.deal_stage_rules
  for update to authenticated
  using (public.crm_can_manage_deal_rules(tenant_id))
  with check (public.crm_can_manage_deal_rules(tenant_id));
drop policy if exists deal_stage_rules_delete on public.deal_stage_rules;
create policy deal_stage_rules_delete on public.deal_stage_rules
  for delete to authenticated using (public.crm_can_manage_deal_rules(tenant_id));

create or replace function public.crm_deal_stage_rules_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.required_fields := (
    select coalesce(array_agg(distinct f order by f), '{}'::text[])
    from unnest(new.required_fields) f where f is not null
  );
  if tg_op = 'UPDATE' then
    new.tenant_id := old.tenant_id;
    new.to_stage := old.to_stage;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  else
    new.created_by := auth.uid();
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists crm_deal_stage_rules_guard on public.deal_stage_rules;
create trigger crm_deal_stage_rules_guard
  before insert or update on public.deal_stage_rules
  for each row execute function public.crm_deal_stage_rules_guard();

-- ---------------------------------------------------------------------------
-- Checking a deal against its stage
-- ---------------------------------------------------------------------------

-- What a deal still lacks for a stage, as labels; empty when nothing is
-- missing or there is no active rule. Internal: reads quotations regardless of
-- the caller's access, so it only returns labels.
create or replace function public.crm_deal_missing_for_stage(_deal public.deals, _stage text)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  required text[];
  missing text[] := '{}';
begin
  select r.required_fields into required
  from public.deal_stage_rules r
  where r.tenant_id = _deal.tenant_id and r.to_stage = _stage and r.is_active;
  if required is null then
    return missing;
  end if;
  if 'amount' = any(required) and coalesce(_deal.amount, 0) <= 0 then
    missing := array_append(missing, 'Amount');
  end if;
  if 'expected_closing_date' = any(required) and _deal.expected_closing_date is null then
    missing := array_append(missing, 'Expected closing date');
  end if;
  if 'company_id' = any(required) and _deal.company_id is null then
    missing := array_append(missing, 'Client organisation');
  end if;
  if 'contact_ids' = any(required) and coalesce(cardinality(_deal.contact_ids), 0) = 0 then
    missing := array_append(missing, 'Contact');
  end if;
  if 'description' = any(required) and nullif(btrim(coalesce(_deal.description, '')), '') is null then
    missing := array_append(missing, 'Description');
  end if;
  if 'reason' = any(required) and nullif(btrim(coalesce(_deal.reason, '')), '') is null then
    missing := array_append(missing, 'Reason');
  end if;
  if 'quotation' = any(required) and (
       _deal.id is null
       or not exists (select 1 from public.quotations q where q.deal_id = _deal.id)) then
    missing := array_append(missing, 'Quotation');
  end if;
  return missing;
end;
$$;

revoke all on function public.crm_deal_missing_for_stage(public.deals, text) from public, anon, authenticated;

create or replace function public.crm_deals_stage_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  missing text[];
begin
  if new.stage is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.stage is not distinct from old.stage then
    return new;
  end if;
  missing := public.crm_deal_missing_for_stage(new, new.stage);
  if cardinality(missing) > 0 then
    raise exception 'To move this deal to %, add: %',
      initcap(replace(lower(new.stage), '_', ' ')), array_to_string(missing, ', ')
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.crm_deals_stage_gate() from public, anon, authenticated;

drop trigger if exists crm_deals_stage_gate on public.deals;
create trigger crm_deals_stage_gate
  before insert or update of stage on public.deals
  for each row execute function public.crm_deals_stage_gate();

-- For the board: what a deal the caller may edit still needs before it can
-- move to a stage (empty = it can move).
create or replace function public.crm_deal_stage_check(_deal_id bigint, _stage text)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.deals;
begin
  select * into d from public.deals where id = _deal_id;
  if d.id is null or not public.crm_can_access_record(
       array['deals.edit'], d.tenant_id,
       array[public.crm_sale_uid(d.sales_id), public.crm_sale_uid(d.owner_id)]) then
    raise exception 'You cannot change this deal' using errcode = '42501';
  end if;
  return public.crm_deal_missing_for_stage(d, _stage);
end;
$$;

revoke all on function public.crm_deal_stage_check(bigint, text) from public, anon;
grant execute on function public.crm_deal_stage_check(bigint, text) to authenticated, service_role;
