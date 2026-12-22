-- Editing and deleting projects safely.
--
-- RLS already decides who may edit (projects.edit) or delete (projects.delete)
-- a project, within their company and record scope. These triggers add what
-- RLS cannot:
--   * a project never moves to another company and keeps its reference number;
--   * a project with invoices or quotations cannot be deleted (mark it
--     cancelled instead), so financial records never lose their project;
--   * on delete, team rows go and chats/meetings/messages are unlinked, not lost;
--   * edits to key fields and every delete are written to the audit log.

-- ---------------------------------------------------------------------------
-- 1. Fields that never change, and updated_at
-- ---------------------------------------------------------------------------
create or replace function public.crm_projects_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tenant_id is distinct from old.tenant_id then
    raise exception using errcode = '42501',
      message = 'A project cannot be moved to another company';
  end if;
  if new.reference_no is distinct from old.reference_no then
    raise exception using errcode = '42501',
      message = 'The project reference number cannot be changed';
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception using errcode = '42501',
      message = 'The project creator cannot be changed';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists crm_projects_guard_update on public.projects;
create trigger crm_projects_guard_update
  before update on public.projects
  for each row execute function public.crm_projects_guard_update();

-- ---------------------------------------------------------------------------
-- 2. Safe delete
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER so it can count invoices/quotations the caller may not see
-- and unlink rows in other tables. (Several of those tables store project_id
-- as text, hence the casts.) It runs only for a row RLS already let the
-- caller delete, and touches nothing but rows linked to that project.
create or replace function public.crm_projects_guard_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  invoice_count integer;
  quotation_count integer;
begin
  select count(*) into invoice_count from public.invoices where project_id = old.id;
  select count(*) into quotation_count from public.quotations where project_id = old.id::text;
  if invoice_count > 0 or quotation_count > 0 then
    raise exception using errcode = '23503',
      message = format(
        'This project has %s invoice(s) and %s quotation(s), so it cannot be deleted. Mark it as cancelled instead.',
        invoice_count, quotation_count);
  end if;

  delete from public.project_members where project_id = old.id::text;
  update public.conversations set project_id = null where project_id = old.id::text;
  update public.meetings set project_id = null where project_id = old.id::text;
  update public.messages set project_id = null where project_id = old.id::text;
  return old;
end;
$$;

revoke all on function public.crm_projects_guard_delete() from public, anon, authenticated;

drop trigger if exists crm_projects_guard_delete on public.projects;
create trigger crm_projects_guard_delete
  before delete on public.projects
  for each row execute function public.crm_projects_guard_delete();

-- ---------------------------------------------------------------------------
-- 3. Audit edits to key fields and every delete
-- ---------------------------------------------------------------------------
-- Daily logs, milestones and documents change often and are not audited here.
create or replace function public.crm_projects_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  changes jsonb := '{}'::jsonb;
  col text;
  before_row jsonb := to_jsonb(old);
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

  after_row := to_jsonb(new);
  foreach col in array array['name', 'scope_summary', 'contract_value', 'site_location',
                             'start_date', 'target_completion_date', 'status',
                             'current_stage', 'engineer_id'] loop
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
$$;

revoke all on function public.crm_projects_audit() from public, anon, authenticated;

drop trigger if exists crm_projects_audit on public.projects;
create trigger crm_projects_audit
  after update or delete on public.projects
  for each row execute function public.crm_projects_audit();
