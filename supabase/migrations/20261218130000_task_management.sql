-- Task management: assignment, live status, manager review, recurring daily
-- tasks, end-of-day reports and in-app notifications.
--
-- Builds on 20261218120000_record_scope_access (record scopes, reporting
-- lines). The Atomic contact follow-up tasks keep working: tasks stays one
-- table, sales_id follows the assignee and done_date follows the status.

-- ---------------------------------------------------------------------------
-- 1. Tasks
-- ---------------------------------------------------------------------------

alter table public.tasks alter column contact_id drop not null;

alter table public.tasks
  add column description text,
  add column status text not null default 'todo',
  add column priority text not null default 'normal',
  add column assignee_user_id uuid references auth.users(id) on delete set null,
  add column assigned_by uuid references auth.users(id) on delete set null,
  add column project_id bigint references public.projects(id) on delete set null,
  add column deal_id bigint references public.deals(id) on delete set null,
  add column lead_id bigint references public.leads(id) on delete set null,
  add column started_at timestamptz,
  add column completed_at timestamptz,
  add column updated_at timestamptz not null default now(),
  add column hold_reason text,
  add column review_required boolean not null default false,
  add column reviewed_by uuid references auth.users(id) on delete set null,
  add column reviewed_at timestamptz,
  add column review_comment text,
  add column recurrence_id bigint,
  add column occurrence_date date;

alter table public.tasks
  add constraint tasks_status_check
    check (status in ('todo', 'in_progress', 'on_hold', 'awaiting_review', 'done', 'cancelled')),
  add constraint tasks_priority_check
    check (priority in ('low', 'normal', 'high', 'urgent')),
  add constraint tasks_description_length check (char_length(description) <= 4000),
  add constraint tasks_hold_reason_length check (char_length(hold_reason) <= 500),
  add constraint tasks_review_comment_length check (char_length(review_comment) <= 1000);

update public.tasks
set status = case when done_date is not null then 'done' else 'todo' end,
    completed_at = done_date,
    assignee_user_id = public.crm_sale_uid(sales_id);

create index tasks_assignee_status_idx on public.tasks (assignee_user_id, status);
create index tasks_assigned_by_idx on public.tasks (assigned_by);
create index tasks_tenant_status_due_idx on public.tasks (tenant_id, status, due_date);
create index tasks_project_idx on public.tasks (project_id) where project_id is not null;

-- Keeps the Atomic columns (sales_id, done_date) and the workflow columns in
-- step, whichever screen wrote the row.
create or replace function public.crm_tasks_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.assigned_by := coalesce(new.assigned_by, actor);
    new.assignee_user_id := coalesce(new.assignee_user_id, public.crm_sale_uid(new.sales_id), actor);
    if new.done_date is not null and new.status = 'todo' then
      new.status := 'done';
    end if;
  elsif new.done_date is distinct from old.done_date and new.status is not distinct from old.status then
    -- the Atomic "done" checkbox
    new.status := case when new.done_date is null then 'todo' else 'done' end;
  end if;

  if tg_op = 'INSERT' or new.assignee_user_id is distinct from old.assignee_user_id then
    new.sales_id := (select s.id from public.sales s where s.user_id = new.assignee_user_id);
  elsif new.sales_id is distinct from old.sales_id then
    new.assignee_user_id := public.crm_sale_uid(new.sales_id);
  end if;

  if new.status = 'done' then
    new.done_date := coalesce(new.done_date, now());
    new.completed_at := coalesce(new.completed_at, new.done_date);
  else
    new.done_date := null;
    new.completed_at := null;
  end if;
  if new.status = 'in_progress' and new.started_at is null then
    new.started_at := now();
  end if;
  if new.status <> 'on_hold' then
    new.hold_reason := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Workflow rules for people (service-role jobs and migrations are exempt).
create or replace function public.crm_tasks_workflow()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  is_assignee_only boolean;
begin
  if actor is null or new.status is not distinct from old.status then
    return new;
  end if;
  is_assignee_only := actor = new.assignee_user_id and actor is distinct from new.assigned_by;

  if new.status = 'on_hold' and coalesce(trim(new.hold_reason), '') = '' then
    raise exception using errcode = '22023', message = 'Give a reason for putting the task on hold';
  end if;

  if old.status = 'awaiting_review' and new.status in ('done', 'in_progress', 'todo') then
    if is_assignee_only then
      raise exception using errcode = '42501', message = 'Someone else must review this task';
    end if;
    if new.status <> 'done' and coalesce(trim(new.review_comment), '') = '' then
      raise exception using errcode = '22023', message = 'Add a comment explaining what needs to change';
    end if;
    new.reviewed_by := actor;
    new.reviewed_at := now();
  elsif new.status = 'done' and new.review_required and is_assignee_only then
    -- the assignee finishing a reviewed task hands it over for review
    new.status := 'awaiting_review';
    new.done_date := null;
    new.completed_at := null;
    new.review_comment := null;
  end if;

  if new.status = 'cancelled' and is_assignee_only then
    raise exception using errcode = '42501', message = 'Only the person who assigned the task can cancel it';
  end if;
  return new;
end;
$$;

-- Trigger order is alphabetical: sync, then workflow, then Atomic's
-- set_task_sales_id_trigger (a no-op once sales_id is set).
create trigger crm_tasks_10_sync
  before insert or update on public.tasks
  for each row execute function public.crm_tasks_sync();
create trigger crm_tasks_20_workflow
  before update on public.tasks
  for each row execute function public.crm_tasks_workflow();

-- Owners now include the assignee and, for reading, the person who assigned
-- it. Creating or reassigning still requires the assignee to be in scope.
drop policy crm_scope_tasks_select on public.tasks;
drop policy crm_scope_tasks_insert on public.tasks;
drop policy crm_scope_tasks_update on public.tasks;
drop policy crm_scope_tasks_delete on public.tasks;

create policy crm_scope_tasks_select on public.tasks as restrictive for select to authenticated
  using (public.crm_can_access_record(array['tasks.list','tasks.show','tasks.view'], tenant_id,
    array[public.crm_sale_uid(sales_id), assignee_user_id, assigned_by]));
create policy crm_scope_tasks_insert on public.tasks as restrictive for insert to authenticated
  with check (public.crm_can_access_record(array['tasks.create'], tenant_id,
    array[public.crm_sale_uid(sales_id), assignee_user_id]));
create policy crm_scope_tasks_update on public.tasks as restrictive for update to authenticated
  using (public.crm_can_access_record(array['tasks.edit'], tenant_id,
    array[public.crm_sale_uid(sales_id), assignee_user_id, assigned_by]))
  with check (public.crm_can_access_record(array['tasks.edit'], tenant_id,
    array[public.crm_sale_uid(sales_id), assignee_user_id]));
create policy crm_scope_tasks_delete on public.tasks as restrictive for delete to authenticated
  using (public.crm_can_access_record(array['tasks.delete'], tenant_id,
    array[public.crm_sale_uid(sales_id), assignee_user_id, assigned_by]));

-- ---------------------------------------------------------------------------
-- 2. Activity log (insert-only, written by triggers and functions)
-- ---------------------------------------------------------------------------

create table public.task_activity (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id),
  task_id bigint not null references public.tasks(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('created', 'assigned', 'status_changed', 'commented', 'due_changed', 'reviewed')),
  from_value text,
  to_value text,
  comment text check (char_length(comment) <= 2000),
  created_at timestamptz not null default now()
);
create index task_activity_task_idx on public.task_activity (task_id, created_at);
alter table public.task_activity enable row level security;

-- Visible to whoever can see the task (the tasks policies apply inside).
create policy task_activity_read on public.task_activity for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_activity.task_id));

revoke all on public.task_activity from anon, authenticated;
grant select on public.task_activity to authenticated;

create or replace function public.crm_notify(
  _tenant_id bigint,
  _user_id uuid,
  _actor uuid,
  _type text,
  _title text,
  _body text,
  _payload jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if _user_id is null or _user_id is not distinct from _actor then
    return;
  end if;
  insert into public.user_notifications (tenant_id, user_id, notification_type, title, body, payload)
  values (coalesce(_tenant_id, 1), _user_id, _type, left(_title, 200), left(_body, 500), coalesce(_payload, '{}'::jsonb));
end;
$$;

create or replace function public.crm_person_name(_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(trim(concat_ws(' ', s.first_name, s.last_name)), '')
     from public.sales s where s.user_id = _user_id),
    'Someone');
$$;

create or replace function public.crm_tasks_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  tenant bigint := coalesce(new.tenant_id, 1);
  title text := coalesce(nullif(trim(new.text), ''), 'Untitled task');
  payload jsonb := jsonb_build_object('task_id', new.id);
  who text := public.crm_person_name(actor);
begin
  if tg_op = 'INSERT' then
    insert into public.task_activity (tenant_id, task_id, actor_user_id, kind, to_value)
    values (tenant, new.id, actor, 'created', new.assignee_user_id::text);
    if new.recurrence_id is null then
      perform public.crm_notify(tenant, new.assignee_user_id, coalesce(actor, new.assigned_by), 'task_assigned',
        'New task: ' || title, who || ' assigned you a task', payload);
    end if;
    return new;
  end if;

  if new.assignee_user_id is distinct from old.assignee_user_id then
    insert into public.task_activity (tenant_id, task_id, actor_user_id, kind, from_value, to_value)
    values (tenant, new.id, actor, 'assigned', old.assignee_user_id::text, new.assignee_user_id::text);
    perform public.crm_notify(tenant, new.assignee_user_id, actor, 'task_assigned',
      'New task: ' || title, who || ' assigned you a task', payload);
  end if;

  if new.due_date is distinct from old.due_date then
    insert into public.task_activity (tenant_id, task_id, actor_user_id, kind, from_value, to_value)
    values (tenant, new.id, actor, 'due_changed', old.due_date::text, new.due_date::text);
  end if;

  if new.status is distinct from old.status then
    insert into public.task_activity (tenant_id, task_id, actor_user_id, kind, from_value, to_value, comment)
    values (tenant, new.id, actor,
      case when old.status = 'awaiting_review' and new.status <> 'cancelled' then 'reviewed' else 'status_changed' end,
      old.status, new.status,
      case
        when new.status = 'on_hold' then new.hold_reason
        when old.status = 'awaiting_review' then new.review_comment
      end);

    if new.status = 'awaiting_review' then
      perform public.crm_notify(tenant, new.assigned_by, actor, 'task_review',
        'Ready for review: ' || title, who || ' finished this task', payload);
    elsif old.status = 'awaiting_review' and new.status = 'done' then
      perform public.crm_notify(tenant, new.assignee_user_id, actor, 'task_approved',
        'Approved: ' || title, who || ' approved your work', payload);
    elsif old.status = 'awaiting_review' and new.status in ('todo', 'in_progress') then
      perform public.crm_notify(tenant, new.assignee_user_id, actor, 'task_sent_back',
        'Sent back: ' || title, coalesce(new.review_comment, who || ' asked for changes'), payload);
    elsif new.status = 'done' then
      perform public.crm_notify(tenant, new.assigned_by, actor, 'task_done',
        'Completed: ' || title, who || ' completed this task', payload);
    elsif new.status = 'on_hold' then
      perform public.crm_notify(tenant, new.assigned_by, actor, 'task_on_hold',
        'On hold: ' || title, new.hold_reason, payload);
    elsif new.status = 'cancelled' then
      perform public.crm_notify(tenant, new.assignee_user_id, actor, 'task_cancelled',
        'Cancelled: ' || title, who || ' cancelled this task', payload);
    end if;
  end if;
  return new;
end;
$$;

create trigger crm_tasks_30_log
  after insert or update on public.tasks
  for each row execute function public.crm_tasks_log();

create or replace function public.crm_add_task_comment(_task_id bigint, _comment text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  t public.tasks;
  saved bigint;
begin
  select * into t from public.tasks where id = _task_id;
  if actor is null or t.id is null or not public.crm_can_access_record(
    array['tasks.list','tasks.show','tasks.view'], t.tenant_id,
    array[public.crm_sale_uid(t.sales_id), t.assignee_user_id, t.assigned_by]
  ) then
    raise exception using errcode = '42501', message = 'You cannot comment on this task';
  end if;
  if char_length(trim(coalesce(_comment, ''))) not between 1 and 2000 then
    raise exception using errcode = '22023', message = 'Write a comment of up to 2000 characters';
  end if;
  insert into public.task_activity (tenant_id, task_id, actor_user_id, kind, comment)
  values (coalesce(t.tenant_id, 1), t.id, actor, 'commented', trim(_comment))
  returning id into saved;
  perform public.crm_notify(t.tenant_id, t.assignee_user_id, actor, 'task_comment',
    'Comment on ' || coalesce(nullif(trim(t.text), ''), 'a task'), left(trim(_comment), 200), jsonb_build_object('task_id', t.id));
  if t.assigned_by is distinct from t.assignee_user_id then
    perform public.crm_notify(t.tenant_id, t.assigned_by, actor, 'task_comment',
      'Comment on ' || coalesce(nullif(trim(t.text), ''), 'a task'), left(trim(_comment), 200), jsonb_build_object('task_id', t.id));
  end if;
  return saved;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Recurring tasks
-- ---------------------------------------------------------------------------

create table public.task_recurrences (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants(id),
  title text not null check (char_length(trim(title)) between 2 and 200),
  description text check (char_length(description) <= 4000),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  assignee_user_id uuid not null references auth.users(id) on delete cascade,
  review_required boolean not null default false,
  project_id bigint references public.projects(id) on delete set null,
  -- ISO weekdays the task repeats on: 1 = Monday ... 7 = Sunday
  weekdays smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[1,2,3,4,5,6,7]::smallint[]),
  due_time time not null default '18:00',
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_generated_on date
);
create index task_recurrences_tenant_idx on public.task_recurrences (tenant_id) where is_active;

alter table public.tasks
  add constraint tasks_recurrence_id_fkey foreign key (recurrence_id)
    references public.task_recurrences(id) on delete set null;
create unique index tasks_recurrence_occurrence_key
  on public.tasks (recurrence_id, occurrence_date) where recurrence_id is not null;

alter table public.task_recurrences enable row level security;
create policy task_recurrences_read on public.task_recurrences for select to authenticated
  using (public.crm_can_access_record(array['tasks.list','tasks.show','tasks.view'], tenant_id, array[assignee_user_id, created_by]));
create policy task_recurrences_insert on public.task_recurrences for insert to authenticated
  with check (created_by = (select auth.uid())
    and public.crm_can_access_record(array['tasks.create'], tenant_id, array[assignee_user_id]));
create policy task_recurrences_update on public.task_recurrences for update to authenticated
  using (public.crm_can_access_record(array['tasks.edit'], tenant_id, array[assignee_user_id, created_by]))
  with check (public.crm_can_access_record(array['tasks.edit'], tenant_id, array[assignee_user_id]));
create policy task_recurrences_delete on public.task_recurrences for delete to authenticated
  using (public.crm_can_access_record(array['tasks.edit'], tenant_id, array[assignee_user_id, created_by]));

revoke all on public.task_recurrences from anon;
grant select, insert, update, delete on public.task_recurrences to authenticated;

-- Creates today's occurrences (Gulf time) of the company's recurring tasks.
-- Idempotent, so any member opening My Day can call it safely.
create or replace function public.crm_generate_recurring_tasks(_tenant_id bigint)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'Asia/Dubai')::date;
  created integer;
begin
  if caller is null or not (public.crm_is_admin() or public.crm_is_tenant_member(_tenant_id)) then
    raise exception using errcode = '42501', message = 'You are not a member of this company';
  end if;

  with due as (
    select r.* from public.task_recurrences r
    where r.tenant_id = _tenant_id
      and r.is_active
      and extract(isodow from today)::smallint = any (r.weekdays)
      and (r.last_generated_on is null or r.last_generated_on < today)
      and (r.created_at at time zone 'Asia/Dubai')::date <= today
  ), inserted as (
    insert into public.tasks (tenant_id, text, description, priority, assignee_user_id, assigned_by,
      project_id, review_required, recurrence_id, occurrence_date, due_date, type)
    select d.tenant_id, d.title, d.description, d.priority, d.assignee_user_id, d.created_by,
      d.project_id, d.review_required, d.id, today, (today + d.due_time) at time zone 'Asia/Dubai', 'None'
    from due d
    on conflict (recurrence_id, occurrence_date) where recurrence_id is not null do nothing
    returning 1
  )
  select count(*) into created from inserted;

  update public.task_recurrences
  set last_generated_on = today
  where tenant_id = _tenant_id and is_active
    and extract(isodow from today)::smallint = any (weekdays)
    and (last_generated_on is null or last_generated_on < today);
  return created;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. End-of-day reports
-- ---------------------------------------------------------------------------

alter table public.daily_reports
  add column plan_for_tomorrow text check (char_length(plan_for_tomorrow) <= 4000),
  add column completed_task_ids bigint[] not null default '{}',
  add column acknowledged_by uuid references auth.users(id) on delete set null,
  add column acknowledged_at timestamptz,
  add column updated_at timestamptz not null default now(),
  add constraint daily_reports_one_per_day unique (user_id, tenant_id, report_date),
  add constraint daily_reports_summary_length check (char_length(summary) <= 4000),
  add constraint daily_reports_blockers_length check (char_length(blockers) <= 4000);

create or replace function public.crm_submit_daily_report(
  _tenant_id bigint,
  _summary text,
  _blockers text,
  _plan_for_tomorrow text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'Asia/Dubai')::date;
  done_ids bigint[];
  saved bigint;
  manager uuid;
begin
  if caller is null or not exists (
    select 1 from public.tenant_memberships m
    join public.sales s on s.user_id = m.user_id and not coalesce(s.disabled, false)
    where m.user_id = caller and m.tenant_id = _tenant_id and m.status = 'active'
  ) then
    raise exception using errcode = '42501', message = 'You are not an active member of this company';
  end if;
  if char_length(trim(coalesce(_summary, ''))) < 2 then
    raise exception using errcode = '22023', message = 'Write a short summary of your day';
  end if;

  select coalesce(array_agg(t.id order by t.id), '{}') into done_ids
  from public.tasks t
  where t.assignee_user_id = caller and t.tenant_id = _tenant_id
    and t.status in ('done', 'awaiting_review')
    and (coalesce(t.completed_at, t.updated_at) at time zone 'Asia/Dubai')::date = today;

  insert into public.daily_reports (tenant_id, user_id, report_date, status, summary, blockers,
    plan_for_tomorrow, completed_task_ids, submitted_at, updated_at)
  values (_tenant_id, caller, today, 'submitted', trim(_summary), nullif(trim(_blockers), ''),
    nullif(trim(_plan_for_tomorrow), ''), done_ids, now(), now())
  on conflict (user_id, tenant_id, report_date) do update
    set status = 'submitted', summary = excluded.summary, blockers = excluded.blockers,
        plan_for_tomorrow = excluded.plan_for_tomorrow, completed_task_ids = excluded.completed_task_ids,
        submitted_at = now(), updated_at = now(), acknowledged_by = null, acknowledged_at = null
  returning id into saved;

  select m.manager_user_id into manager from public.tenant_memberships m
  where m.user_id = caller and m.tenant_id = _tenant_id;
  perform public.crm_notify(_tenant_id, manager, caller, 'daily_report',
    'End-of-day report: ' || public.crm_person_name(caller),
    case when nullif(trim(_blockers), '') is not null then 'Blockers: ' || left(trim(_blockers), 160)
         else cardinality(done_ids) || ' task(s) completed today' end,
    jsonb_build_object('report_id', saved));
  return saved;
end;
$$;

create or replace function public.crm_ack_daily_report(_report_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  r public.daily_reports;
begin
  select * into r from public.daily_reports where id = _report_id;
  if caller is null or r.id is null or r.user_id = caller or not public.crm_can_access_record(
    array['daily_reports.list','daily_reports.show','daily_reports.view'], r.tenant_id, array[r.user_id]
  ) then
    raise exception using errcode = '42501', message = 'You cannot acknowledge this report';
  end if;
  update public.daily_reports
  set acknowledged_by = caller, acknowledged_at = now(), updated_at = now()
  where id = r.id;
  perform public.crm_notify(r.tenant_id, r.user_id, caller, 'daily_report_ack',
    'Report acknowledged', public.crm_person_name(caller) || ' read your end-of-day report',
    jsonb_build_object('report_id', r.id));
end;
$$;

-- Staff roles work with their own and their team's tasks and reports.
insert into public.access_role_permissions (role_id, permission_key, allowed, data_scope)
select r.id, k.permission_key, true, 'team'
from public.access_roles r
cross join (values ('tasks.list'), ('tasks.show'), ('tasks.view'), ('tasks.create'), ('tasks.edit'),
                   ('daily_reports.list'), ('daily_reports.show'), ('daily_reports.view'), ('daily_reports.create')) k(permission_key)
where r.tenant_id is null
  and r.role_key in ('sales', 'lead_gen', 'marketing', 'site_engineer', 'designer')
  and exists (select 1 from public.access_permissions p where p.permission_key = k.permission_key)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 5. Grants and realtime
-- ---------------------------------------------------------------------------

revoke all on function public.crm_tasks_sync() from public, anon, authenticated;
revoke all on function public.crm_tasks_workflow() from public, anon, authenticated;
revoke all on function public.crm_tasks_log() from public, anon, authenticated;
revoke all on function public.crm_notify(bigint, uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.crm_person_name(uuid) from public, anon;
revoke all on function public.crm_add_task_comment(bigint, text) from public, anon;
revoke all on function public.crm_generate_recurring_tasks(bigint) from public, anon;
revoke all on function public.crm_submit_daily_report(bigint, text, text, text) from public, anon;
revoke all on function public.crm_ack_daily_report(bigint) from public, anon;
grant execute on function public.crm_person_name(uuid) to authenticated;
grant execute on function public.crm_add_task_comment(bigint, text) to authenticated;
grant execute on function public.crm_generate_recurring_tasks(bigint) to authenticated;
grant execute on function public.crm_submit_daily_report(bigint, text, text, text) to authenticated;
grant execute on function public.crm_ack_daily_report(bigint) to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['task_activity', 'task_recurrences', 'daily_reports'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
