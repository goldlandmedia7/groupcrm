-- Task checklists: small steps inside a task that the assignee ticks off.
--
-- Who can see a checklist: anyone who can see its task (the task's own RLS
-- decides, through the policy subquery). Who can change it: anyone who may
-- edit the task (tasks.edit within their record scope), the same rule as a
-- status change. Changes go only through the functions below, which also
-- record them in the task's history; there is no direct write access.

create table public.task_checklist_items (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id),
  task_id bigint not null references public.tasks(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  is_done boolean not null default false,
  position integer not null default 0,
  done_by uuid references auth.users(id) on delete set null,
  done_at timestamp with time zone,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint task_checklist_items_done_stamp check (is_done = (done_at is not null))
);

create index task_checklist_items_task_idx
  on public.task_checklist_items (task_id, position, id);

alter table public.task_checklist_items enable row level security;

revoke all on table public.task_checklist_items from public, anon, authenticated;
grant select on table public.task_checklist_items to authenticated;
grant all on table public.task_checklist_items to service_role;

create policy task_checklist_items_read on public.task_checklist_items
  for select to authenticated
  using (exists (
    select 1 from public.tasks t
    where t.id = task_checklist_items.task_id
      and t.tenant_id = task_checklist_items.tenant_id
  ));

-- Progress per task for the task cards; runs with the caller's rights.
create view public.task_checklist_progress
  with (security_invoker = true) as
select
  task_id,
  tenant_id,
  count(*)::integer as total,
  (count(*) filter (where is_done))::integer as done
from public.task_checklist_items
group by task_id, tenant_id;

revoke all on table public.task_checklist_progress from public, anon, authenticated;
grant select on table public.task_checklist_progress to authenticated;

-- History entries for checklist changes.
alter table public.task_activity drop constraint task_activity_kind_check;
alter table public.task_activity add constraint task_activity_kind_check
  check (kind = any (array[
    'created', 'assigned', 'status_changed', 'commented', 'due_changed', 'reviewed',
    'checklist_added', 'checklist_done', 'checklist_reopened', 'checklist_removed'
  ]));

-- Loads a task the caller may edit and that is still open, or raises.
-- Internal: only the checklist functions below call it.
create or replace function public.crm_checklist_editable_task(_task_id bigint)
returns public.tasks
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  t public.tasks;
begin
  select * into t from public.tasks where id = _task_id;
  if auth.uid() is null or t.id is null or not public.crm_can_access_record(
    array['tasks.edit'], t.tenant_id,
    array[public.crm_sale_uid(t.sales_id), t.assignee_user_id, t.assigned_by]
  ) then
    raise exception using errcode = '42501', message = 'You cannot change this task''s checklist';
  end if;
  if t.status in ('done', 'cancelled') then
    raise exception using errcode = '22023', message = 'Reopen the task to change its checklist';
  end if;
  return t;
end;
$function$;

revoke all on function public.crm_checklist_editable_task(bigint) from public, anon, authenticated;

create or replace function public.crm_add_task_checklist_item(_task_id bigint, _title text)
returns bigint
language plpgsql
security definer
set search_path to ''
as $function$
declare
  t public.tasks := public.crm_checklist_editable_task(_task_id);
  clean text := trim(coalesce(_title, ''));
  next_position integer;
  item_count integer;
  saved bigint;
begin
  if char_length(clean) not between 1 and 200 then
    raise exception using errcode = '22023', message = 'Write a checklist step of up to 200 characters';
  end if;
  select count(*), coalesce(max(position), -1) + 1 into item_count, next_position
  from public.task_checklist_items where task_id = t.id;
  if item_count >= 50 then
    raise exception using errcode = '22023', message = 'A task can have up to 50 checklist steps';
  end if;
  insert into public.task_checklist_items (tenant_id, task_id, title, position, created_by)
  values (t.tenant_id, t.id, clean, next_position, auth.uid())
  returning id into saved;
  insert into public.task_activity (tenant_id, task_id, actor_user_id, kind, comment)
  values (t.tenant_id, t.id, auth.uid(), 'checklist_added', clean);
  return saved;
end;
$function$;

create or replace function public.crm_set_task_checklist_item_done(_item_id bigint, _is_done boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  item public.task_checklist_items;
  t public.tasks;
  want boolean := coalesce(_is_done, false);
begin
  select * into item from public.task_checklist_items where id = _item_id;
  if item.id is null then
    raise exception using errcode = '42501', message = 'You cannot change this task''s checklist';
  end if;
  t := public.crm_checklist_editable_task(item.task_id);
  if item.is_done = want then
    return;
  end if;
  update public.task_checklist_items
  set is_done = want,
      done_by = case when want then auth.uid() end,
      done_at = case when want then now() end,
      updated_at = now()
  where id = item.id;
  insert into public.task_activity (tenant_id, task_id, actor_user_id, kind, comment)
  values (t.tenant_id, t.id, auth.uid(),
          case when want then 'checklist_done' else 'checklist_reopened' end, item.title);
end;
$function$;

create or replace function public.crm_delete_task_checklist_item(_item_id bigint)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  item public.task_checklist_items;
  t public.tasks;
begin
  select * into item from public.task_checklist_items where id = _item_id;
  if item.id is null then
    raise exception using errcode = '42501', message = 'You cannot change this task''s checklist';
  end if;
  t := public.crm_checklist_editable_task(item.task_id);
  delete from public.task_checklist_items where id = item.id;
  insert into public.task_activity (tenant_id, task_id, actor_user_id, kind, comment)
  values (t.tenant_id, t.id, auth.uid(), 'checklist_removed', item.title);
end;
$function$;

revoke all on function public.crm_add_task_checklist_item(bigint, text) from public, anon;
revoke all on function public.crm_set_task_checklist_item_done(bigint, boolean) from public, anon;
revoke all on function public.crm_delete_task_checklist_item(bigint) from public, anon;
grant execute on function public.crm_add_task_checklist_item(bigint, text) to authenticated, service_role;
grant execute on function public.crm_set_task_checklist_item_done(bigint, boolean) to authenticated, service_role;
grant execute on function public.crm_delete_task_checklist_item(bigint) to authenticated, service_role;
