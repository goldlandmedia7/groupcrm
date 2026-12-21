-- Authorities, permit expiry and completion on projects, for the project import
-- (Goldland's project sheet) and for tracking authority approvals per project.
--
-- authorities           which authorities the project needs (DM, DCD, DDA, ...)
-- completed_authorities which of them have issued completion
-- permit_expiry_date    when the current permit expires
--
-- The audit function is the live one (from 20261221200000_project_edit_delete)
-- extended to record project creation and changes to the new columns, so an
-- import leaves one audit row per project it creates or updates.

alter table public.projects
  add column if not exists authorities text[] not null default '{}',
  add column if not exists completed_authorities text[] not null default '{}',
  add column if not exists permit_expiry_date date;

comment on column public.projects.authorities is
  'Authorities whose approval the project needs, e.g. {DM,DCD,DEWA}.';
comment on column public.projects.completed_authorities is
  'Authorities that have issued completion for this project.';
comment on column public.projects.permit_expiry_date is
  'Expiry date of the current permit, when known.';

-- Expiring permits are looked up by date across a company's projects.
create index if not exists idx_projects_tenant_permit_expiry
  on public.projects (tenant_id, permit_expiry_date)
  where permit_expiry_date is not null;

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
    values (actor, new.tenant_id, 'project.created', jsonb_build_object(
      'project_id', new.id, 'reference_no', new.reference_no, 'name', new.name,
      'status', new.status, 'current_stage', new.current_stage));
    return null;
  end if;

  before_row := to_jsonb(old);
  after_row := to_jsonb(new);
  foreach col in array array['name', 'scope_summary', 'contract_value', 'site_location',
                             'start_date', 'target_completion_date', 'status',
                             'current_stage', 'engineer_id', 'authorities',
                             'completed_authorities', 'permit_expiry_date'] loop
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
