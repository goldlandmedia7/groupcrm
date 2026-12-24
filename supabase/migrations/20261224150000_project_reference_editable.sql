-- Project reference numbers typed in or corrected by hand.
--
-- Projects are often numbered outside the CRM (GLP-04-JAN-2026), and a typed
-- reference can be wrong (GLP-06-JAN-206). The reference may now be set on
-- create and corrected on edit:
-- * On create, a non-blank reference_no is kept after checks; blank keeps the
--   automatic GL-PRJ-2026-001 number.
-- * On edit, a changed reference is checked; a blank one keeps the old number.
-- * Checks: 1 to 40 characters, starting with a letter or digit, then letters,
--   digits, spaces, dots, slashes, underscores or dashes; unique per company
--   (the existing projects_tenant_reference_no_key index is the final guard).
-- Links to a project use its id, so a new reference shows everywhere at once.
-- Changes are recorded in the project audit trail.

create or replace function public.crm_check_project_reference(
  _tenant_id bigint, _reference text, _project_id bigint)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if _reference !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$' then
    raise exception 'A project reference can have up to 40 letters, numbers, spaces, dashes, dots or slashes.'
      using errcode = '23514';
  end if;
  if exists (select 1 from public.projects p
              where p.tenant_id = _tenant_id and p.reference_no = _reference
                and p.id is distinct from _project_id) then
    raise exception 'Project reference % is already used by this company.', _reference
      using errcode = '23505';
  end if;
  return _reference;
end;
$$;

revoke all on function public.crm_check_project_reference(bigint, text, bigint) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_assign_project_reference()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  prefix text;
  ref_year text := to_char(coalesce(new.created_at, now()), 'YYYY');
  next_number integer;
begin
  new.created_by := coalesce(new.created_by, auth.uid());

  if coalesce(btrim(new.reference_no), '') <> '' then
    new.reference_no := public.crm_check_project_reference(new.tenant_id, btrim(new.reference_no), null);
    return new;
  end if;

  prefix := case new.tenant_id
    when 1 then 'GL'
    when 2 then 'AT'
    when 3 then 'CV'
    else 'GR'
  end;

  -- Serialises numbering per company and year; released at commit.
  perform pg_advisory_xact_lock(hashtext('project_reference:' || new.tenant_id || ':' || ref_year));

  select coalesce(max(substring(p.reference_no from '^[A-Z]+-PRJ-[0-9]{4}-([0-9]+)$')::integer), 0) + 1
    into next_number
  from public.projects p
  where p.tenant_id = new.tenant_id
    and p.reference_no like prefix || '-PRJ-' || ref_year || '-%';

  new.reference_no := prefix || '-PRJ-' || ref_year || '-' || lpad(next_number::text, 3, '0');
  return new;
end;
$function$;

-- SECURITY DEFINER so the duplicate check sees every project of the company,
-- not only those the editor's record scope shows. It reads only OLD and NEW.
CREATE OR REPLACE FUNCTION public.crm_projects_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.tenant_id is distinct from old.tenant_id then
    raise exception using errcode = '42501',
      message = 'A project cannot be moved to another company';
  end if;
  if new.reference_no is distinct from old.reference_no then
    if coalesce(btrim(new.reference_no), '') = '' then
      new.reference_no := old.reference_no;
    else
      new.reference_no := public.crm_check_project_reference(old.tenant_id, btrim(new.reference_no), old.id);
    end if;
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception using errcode = '42501',
      message = 'The project creator cannot be changed';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

-- Record reference changes in the project history (live body, one column added).
CREATE OR REPLACE FUNCTION public.crm_projects_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  changes jsonb := '{}'::jsonb;
  col text;
  diff jsonb;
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
                             'advance_reference', 'reference_no'] loop
    if before_row -> col is distinct from after_row -> col then
      changes := changes || jsonb_build_object(col, jsonb_build_object(
        'from', public.crm_audit_value(before_row -> col),
        'to', public.crm_audit_value(after_row -> col)));
    end if;
  end loop;

  foreach col in array array['milestones', 'daily_logs', 'team_members', 'noc_documents'] loop
    if before_row -> col is distinct from after_row -> col then
      diff := public.crm_audit_list_diff(
        before_row -> col, after_row -> col,
        case col when 'daily_logs' then 'date' when 'team_members' then 'name' else 'title' end,
        case col
          when 'milestones' then array['completed', 'due_date']
          when 'daily_logs' then array['work_summary', 'manpower_count']
          when 'team_members' then array['role']
          else array['status', 'expiry_date']
        end);
      if diff <> '{}'::jsonb then
        changes := changes || jsonb_build_object(col, jsonb_build_object('list', diff));
      end if;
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
