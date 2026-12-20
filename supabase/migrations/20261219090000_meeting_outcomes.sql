-- Meeting outcomes: notes, decisions and action items recorded against a
-- meeting, where an action item can become a real task.
--
-- meeting_outcomes already exists (empty, with RLS: readable by people who
-- can see the meeting, writable by its host or by meetings.edit). This adds
-- what an outcome needs: its kind, who wrote it, and the task it became.
-- The in-call log (meetings.outcomes JSON) is unchanged.

alter table public.meeting_outcomes
  add column kind text not null default 'decision',
  add column created_by uuid default auth.uid() references auth.users(id) on delete set null,
  add column task_id bigint references public.tasks(id) on delete set null,
  add constraint meeting_outcomes_kind_check check (kind in ('note', 'decision', 'action')),
  add constraint meeting_outcomes_decision_length check (char_length(decision) between 1 and 1000),
  add constraint meeting_outcomes_task_only_for_actions check (task_id is null or kind = 'action');

create index meeting_outcomes_meeting_idx on public.meeting_outcomes (meeting_id, created_at);

-- Authors are stamped from the session, and a task link can only be set
-- once, to a task in the meeting's company that the caller can see.
create or replace function public.crm_meeting_outcomes_guard()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    if new.task_id is not null then
      raise exception using errcode = '42501', message = 'Create the task from the action item instead';
    end if;
    return new;
  end if;
  new.created_by := old.created_by;
  new.meeting_id := old.meeting_id;
  if new.task_id is distinct from old.task_id then
    if old.task_id is not null or new.task_id is null or not exists (
      select 1
      from public.tasks t
      join public.meetings m on m.id = new.meeting_id
      where t.id = new.task_id and t.tenant_id = m.tenant_id
    ) then
      raise exception using errcode = '42501', message = 'This action item cannot be linked to that task';
    end if;
  end if;
  return new;
end;
$function$;

create trigger crm_meeting_outcomes_guard
  before insert or update on public.meeting_outcomes
  for each row execute function public.crm_meeting_outcomes_guard();

-- Turns an action item into a task. Runs with the caller's own rights, so
-- the tasks and meeting_outcomes RLS policies decide: the caller must be
-- able to create the task (tasks.create in the meeting's company, within
-- their scope) and to edit the meeting.
create or replace function public.crm_create_task_from_meeting_outcome(
  _outcome_id bigint,
  _assignee_user_id uuid,
  _due_date timestamp with time zone default null
)
returns bigint
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  outcome public.meeting_outcomes;
  meeting public.meetings;
  new_task_id bigint;
  linked integer;
begin
  select o.* into outcome from public.meeting_outcomes o where o.id = _outcome_id for update;
  if auth.uid() is null or outcome.id is null then
    raise exception using errcode = '42501', message = 'You cannot create a task from this outcome';
  end if;
  select m.* into meeting from public.meetings m where m.id = outcome.meeting_id;
  if meeting.id is null then
    raise exception using errcode = '42501', message = 'You cannot create a task from this outcome';
  end if;
  if outcome.kind <> 'action' then
    raise exception using errcode = '22023', message = 'Only action items can become tasks';
  end if;
  if outcome.task_id is not null then
    raise exception using errcode = '22023', message = 'A task already exists for this action item';
  end if;
  if _assignee_user_id is null or not exists (
    select 1 from public.crm_assignable_users(meeting.tenant_id, 'tasks.create') a
    where a.user_id = _assignee_user_id
  ) then
    raise exception using errcode = '42501', message = 'You cannot assign a task to this person';
  end if;

  insert into public.tasks (tenant_id, text, description, type, status, priority, assignee_user_id, due_date)
  values (meeting.tenant_id, left(outcome.decision, 500),
          'From the meeting "' || left(meeting.title, 200) || '"',
          'None', 'todo', 'normal', _assignee_user_id, _due_date)
  returning id into new_task_id;

  update public.meeting_outcomes set task_id = new_task_id where id = outcome.id;
  get diagnostics linked = row_count;
  if linked = 0 then
    raise exception using errcode = '42501', message = 'Only the host or a meeting editor can create tasks from outcomes';
  end if;
  return new_task_id;
end;
$function$;

revoke all on function public.crm_meeting_outcomes_guard() from public, anon, authenticated;
revoke all on function public.crm_create_task_from_meeting_outcome(bigint, uuid, timestamp with time zone) from public, anon;
grant execute on function public.crm_create_task_from_meeting_outcome(bigint, uuid, timestamp with time zone) to authenticated;

-- Outcomes are written by signed-in staff only.
revoke all on table public.meeting_outcomes from anon;
