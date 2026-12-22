-- Lead to project conversion, gated on the client's advance payment.
--
-- A lead (public.deals, shown as "Leads") becomes a project only once the
-- client has paid an advance. crm_convert_deal_to_project does the whole
-- conversion in one transaction: it records the advance on the new project,
-- links the project to the lead, and moves the lead to WON. A lead converts
-- once (unique deal_id). The function runs as the caller, so projects RLS
-- (projects.create) and deals RLS (deals.edit, record scope) and the deal
-- stage rules all still apply.

alter table public.projects
  add column if not exists deal_id bigint references public.deals (id) on delete set null,
  add column if not exists advance_amount numeric(14, 2),
  add column if not exists advance_paid_on date,
  add column if not exists advance_method text,
  add column if not exists advance_reference text;

alter table public.projects
  drop constraint if exists projects_advance_amount_positive,
  add constraint projects_advance_amount_positive
    check (advance_amount is null or advance_amount > 0),
  drop constraint if exists projects_advance_method_known,
  add constraint projects_advance_method_known
    check (advance_method is null
           or advance_method in ('bank_transfer', 'cheque', 'card', 'cash')),
  drop constraint if exists projects_advance_reference_length,
  add constraint projects_advance_reference_length
    check (advance_reference is null or char_length(advance_reference) <= 80);

comment on column public.projects.deal_id is 'Lead this project was converted from.';
comment on column public.projects.advance_amount is 'Advance paid by the client before the project started (AED).';

-- One project per lead, also under two simultaneous conversions.
create unique index if not exists idx_projects_deal_id_unique
  on public.projects (deal_id) where deal_id is not null;

create or replace function public.crm_convert_deal_to_project(
  _deal_id bigint,
  _advance_amount numeric,
  _advance_paid_on date,
  _advance_method text,
  _advance_reference text,
  _contract_value numeric,
  _target_date date,
  _site_location text,
  _scope text default null,
  _engineer_id bigint default null,
  _milestones jsonb default '[]'::jsonb
)
 returns public.projects
 language plpgsql
 security invoker
 set search_path to ''
as $function$
declare
  deal public.deals;
  existing_ref text;
  today date := (now() at time zone 'Asia/Dubai')::date;
  created public.projects;
begin
  if auth.uid() is null then
    raise exception 'Sign in to convert a lead' using errcode = '42501';
  end if;

  -- FOR UPDATE needs the deals UPDATE policy too: only people who may edit
  -- this lead get past this line, and two conversions cannot interleave.
  select * into deal from public.deals d where d.id = _deal_id for update;
  if not found then
    raise exception 'Lead not found, or you are not allowed to edit it' using errcode = '42501';
  end if;
  if deal.archived_at is not null then
    raise exception 'This lead is archived; restore it before converting' using errcode = '23514';
  end if;

  select p.reference_no into existing_ref from public.projects p where p.deal_id = _deal_id;
  if found then
    raise exception 'This lead is already project %', coalesce(existing_ref, '(no reference)')
      using errcode = '23505';
  end if;

  if _advance_amount is null or _advance_amount <= 0 then
    raise exception 'Enter the advance payment received' using errcode = '23514';
  end if;
  if _advance_paid_on is null or _advance_paid_on > today then
    raise exception 'The advance payment date cannot be in the future' using errcode = '23514';
  end if;
  if _advance_method is null
     or _advance_method not in ('bank_transfer', 'cheque', 'card', 'cash') then
    raise exception 'Choose how the advance was paid' using errcode = '23514';
  end if;
  if _advance_method <> 'cash' and coalesce(btrim(_advance_reference), '') = '' then
    raise exception 'Enter the transfer, cheque or card reference of the advance'
      using errcode = '23514';
  end if;
  if _contract_value is null or _contract_value < 0 then
    raise exception 'Enter the contract value' using errcode = '23514';
  end if;
  if _contract_value > 0 and _advance_amount > _contract_value then
    raise exception 'The advance cannot be more than the contract value' using errcode = '23514';
  end if;
  if coalesce(btrim(_site_location), '') = '' then
    raise exception 'Enter the site location' using errcode = '23514';
  end if;

  insert into public.projects (
    tenant_id, deal_id, name, scope_summary, site_location, contract_value,
    status, current_stage, progress_percent, start_date, target_completion_date,
    engineer_id, created_by, milestones,
    advance_amount, advance_paid_on, advance_method, advance_reference)
  values (
    deal.tenant_id, deal.id, deal.name,
    coalesce(nullif(btrim(_scope), ''), deal.description),
    btrim(_site_location), _contract_value,
    'in_progress', 'New Project', 10, today, _target_date,
    _engineer_id, auth.uid(), coalesce(_milestones, '[]'::jsonb),
    _advance_amount, _advance_paid_on, _advance_method,
    nullif(btrim(_advance_reference), ''))
  returning * into created;

  -- Stage rules for WON (crm_deals_stage_gate) still apply; a refusal undoes
  -- the project as well.
  update public.deals
     set stage = 'WON', converted_at = now(), updated_at = now()
   where id = deal.id;

  return created;
end;
$function$;

revoke all on function public.crm_convert_deal_to_project(
  bigint, numeric, date, text, text, numeric, date, text, text, bigint, jsonb)
  from public, anon;
grant execute on function public.crm_convert_deal_to_project(
  bigint, numeric, date, text, text, numeric, date, text, text, bigint, jsonb)
  to authenticated;

-- Project audit (live body from 20261221210000) now also records the lead
-- and the advance on creation, and changes to the advance afterwards.
create or replace function public.crm_projects_audit()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  actor uuid := auth.uid();
  changes jsonb := '{}'::jsonb;
  col text;
  before_row jsonb;
  after_row jsonb;
begin
  -- System jobs and migrations have no person to record.
  if actor is null then
    return null;
  end if;

  if tg_op = 'DELETE' then
    insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
    values (actor, old.tenant_id, 'project.deleted', jsonb_build_object(
      'project_id', old.id, 'reference_no', old.reference_no, 'name', old.name,
      'contract_value', old.contract_value, 'status', old.status));
    return null;
  end if;

  if tg_op = 'INSERT' then
    insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
    values (actor, new.tenant_id, 'project.created', jsonb_strip_nulls(jsonb_build_object(
      'project_id', new.id, 'reference_no', new.reference_no, 'name', new.name,
      'status', new.status, 'current_stage', new.current_stage,
      'deal_id', new.deal_id, 'advance_amount', new.advance_amount,
      'advance_paid_on', new.advance_paid_on, 'advance_method', new.advance_method,
      'advance_reference', new.advance_reference)));
    return null;
  end if;

  before_row := to_jsonb(old);
  after_row := to_jsonb(new);
  foreach col in array array['name', 'scope_summary', 'contract_value', 'site_location',
                             'start_date', 'target_completion_date', 'status',
                             'current_stage', 'engineer_id', 'authorities',
                             'completed_authorities', 'permit_expiry_date', 'deal_id',
                             'advance_amount', 'advance_paid_on', 'advance_method',
                             'advance_reference'] loop
    if before_row -> col is distinct from after_row -> col then
      changes := changes || jsonb_build_object(col,
        jsonb_build_object('from', before_row -> col, 'to', after_row -> col));
    end if;
  end loop;

  if changes <> '{}'::jsonb then
    insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
    values (actor, new.tenant_id, 'project.updated', jsonb_build_object(
      'project_id', new.id, 'reference_no', new.reference_no, 'changes', changes));
  end if;
  return null;
end;
$function$;

revoke all on function public.crm_projects_audit() from public, anon, authenticated;

drop trigger if exists crm_projects_audit on public.projects;
create trigger crm_projects_audit
  after insert or update or delete on public.projects
  for each row execute function public.crm_projects_audit();
