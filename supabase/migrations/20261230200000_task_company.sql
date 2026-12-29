-- A task belongs to the company of the record it is about.
--
-- Tasks added from a contact did not say which company they were for, so the
-- column default put them in company 1 and staff of other companies were refused.
-- * The company comes from the contact, else the deal, else the project, whatever
--   the caller sends. Row level security then checks the caller in that company.
-- * A task about none of these keeps the company it is given. If that is missing it
--   is the caller's only company, otherwise the insert fails and says why.
-- * Tasks follow their record to another company, with their history and checklist.
-- * Tasks already saved under the wrong company are corrected.

create or replace function public.crm_set_task_tenant()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.tenant_id := coalesce(
    (select c.tenant_id from public.contacts c where c.id = new.contact_id),
    (select d.tenant_id from public.deals d where d.id = new.deal_id),
    (select p.tenant_id from public.projects p where p.id = new.project_id),
    new.tenant_id);
  return new;
end;
$$;

create or replace function public.crm_move_tasks_with_record()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Writing the company makes crm_set_task_tenant() work it out again.
  if tg_table_name = 'contacts' then
    update public.tasks set tenant_id = new.tenant_id where contact_id = new.id;
  elsif tg_table_name = 'deals' then
    update public.tasks set tenant_id = new.tenant_id where deal_id = new.id;
  else
    update public.tasks set tenant_id = new.tenant_id where project_id = new.id;
  end if;
  return new;
end;
$$;

create or replace function public.crm_move_task_details()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.task_activity set tenant_id = new.tenant_id where task_id = new.id;
  update public.task_checklist_items set tenant_id = new.tenant_id where task_id = new.id;
  return new;
end;
$$;

revoke all on function public.crm_set_task_tenant() from public, anon, authenticated;
revoke all on function public.crm_move_tasks_with_record() from public, anon, authenticated;
revoke all on function public.crm_move_task_details() from public, anon, authenticated;

alter table public.tasks alter column tenant_id drop default;

-- "05_" and "06_" run before the triggers that read the company.
drop trigger if exists "05_set_task_tenant" on public.tasks;
create trigger "05_set_task_tenant"
before insert or update of contact_id, deal_id, project_id, tenant_id on public.tasks
for each row execute function public.crm_set_task_tenant();
drop trigger if exists "06_default_record_tenant" on public.tasks;
create trigger "06_default_record_tenant" before insert on public.tasks
for each row execute function public.crm_default_record_tenant('tasks.create');
drop trigger if exists crm_move_task_details on public.tasks;
create trigger crm_move_task_details after update on public.tasks
for each row when (old.tenant_id is distinct from new.tenant_id)
execute function public.crm_move_task_details();

drop trigger if exists crm_move_tasks_with_record on public.contacts;
create trigger crm_move_tasks_with_record after update on public.contacts
for each row when (old.tenant_id is distinct from new.tenant_id)
execute function public.crm_move_tasks_with_record();
drop trigger if exists crm_move_tasks_with_record on public.deals;
create trigger crm_move_tasks_with_record after update on public.deals
for each row when (old.tenant_id is distinct from new.tenant_id)
execute function public.crm_move_tasks_with_record();
drop trigger if exists crm_move_tasks_with_record on public.projects;
create trigger crm_move_tasks_with_record after update on public.projects
for each row when (old.tenant_id is distinct from new.tenant_id)
execute function public.crm_move_tasks_with_record();

update public.tasks t set tenant_id = r.tenant_id
  from (
    select k.id, coalesce(c.tenant_id, d.tenant_id, p.tenant_id) as tenant_id
      from public.tasks k
      left join public.contacts c on c.id = k.contact_id
      left join public.deals d on d.id = k.deal_id
      left join public.projects p on p.id = k.project_id
  ) r
 where r.id = t.id and r.tenant_id is not null and t.tenant_id is distinct from r.tenant_id;
