-- Comments and reviews on projects.
--
-- A note belongs to one project and inherits its access: whoever can open the
-- project (projects RLS, including record scope) can read its notes and add
-- one. Only the author edits a note; the author or someone allowed to manage
-- or delete the company's projects removes it. Every change is audited.
--
-- kind = 'comment'  free note on the project
-- kind = 'review'   a project review, with a verdict in review_status

create table if not exists public.project_notes (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  project_id bigint not null references public.projects (id) on delete cascade,
  sales_id bigint references public.sales (id),
  kind text not null default 'comment' check (kind in ('comment', 'review')),
  review_status text check (review_status in ('on_track', 'needs_attention', 'at_risk')),
  text text not null check (char_length(btrim(text)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_notes_review_status_matches_kind
    check ((kind = 'review') = (review_status is not null))
);

comment on table public.project_notes is
  'Comments and reviews written on a project; access follows the project.';

create index if not exists idx_project_notes_project_created
  on public.project_notes (project_id, created_at desc);
create index if not exists idx_project_notes_tenant
  on public.project_notes (tenant_id);

-- The author and company always come from the database, never the browser.
-- Runs as the caller, so a project the caller cannot see is "not found".
create or replace function public.crm_project_notes_before_write()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  project_tenant bigint;
begin
  if tg_op = 'INSERT' then
    select p.tenant_id into project_tenant
      from public.projects p where p.id = new.project_id;
    if project_tenant is null then
      raise exception 'Project not found' using errcode = '42501';
    end if;
    new.tenant_id := project_tenant;
    new.sales_id := (select s.id from public.sales s where s.user_id = auth.uid());
    if new.sales_id is null then
      raise exception 'Only CRM users can write project notes' using errcode = '42501';
    end if;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.project_id is distinct from old.project_id
     or new.tenant_id is distinct from old.tenant_id
     or new.sales_id is distinct from old.sales_id
     or new.created_at is distinct from old.created_at then
    raise exception 'A note cannot be moved to another project or author' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists crm_project_notes_before_write on public.project_notes;
create trigger crm_project_notes_before_write
  before insert or update on public.project_notes
  for each row execute function public.crm_project_notes_before_write();

-- Audit log is insert-only and closed to users, hence security definer.
create or replace function public.crm_project_notes_audit()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  actor uuid := auth.uid();
  note public.project_notes;
  details jsonb;
begin
  if actor is null then
    return null;
  end if;
  note := case when tg_op = 'DELETE' then old else new end;
  details := jsonb_build_object(
    'note_id', note.id, 'project_id', note.project_id,
    'kind', note.kind, 'review_status', note.review_status);

  if tg_op = 'UPDATE' then
    if old.text is not distinct from new.text
       and old.review_status is not distinct from new.review_status
       and old.kind is not distinct from new.kind then
      return null;
    end if;
    details := details || jsonb_build_object(
      'previous_text', left(old.text, 1000),
      'previous_review_status', old.review_status);
  elsif tg_op = 'DELETE' then
    details := details || jsonb_build_object(
      'author_sales_id', old.sales_id, 'text', left(old.text, 1000));
  end if;

  insert into public.user_access_audit_events (actor_user_id, tenant_id, action, details)
  values (actor, note.tenant_id,
          'project_note.' || case tg_op when 'INSERT' then 'created'
                                        when 'UPDATE' then 'updated'
                                        else 'deleted' end,
          details);
  return null;
end;
$function$;

revoke all on function public.crm_project_notes_audit() from public, anon, authenticated;
revoke all on function public.crm_project_notes_before_write() from public, anon;

drop trigger if exists crm_project_notes_audit on public.project_notes;
create trigger crm_project_notes_audit
  after insert or update or delete on public.project_notes
  for each row execute function public.crm_project_notes_audit();

alter table public.project_notes enable row level security;

revoke all on table public.project_notes from anon;
grant select, insert, update, delete on table public.project_notes to authenticated;

-- "Can see the project" is checked through the projects table itself, whose
-- RLS applies to the caller inside these sub-queries.
drop policy if exists project_notes_select on public.project_notes;
create policy project_notes_select on public.project_notes
  for select to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_notes.project_id and p.tenant_id = project_notes.tenant_id));

drop policy if exists project_notes_insert on public.project_notes;
create policy project_notes_insert on public.project_notes
  for insert to authenticated
  with check (
    public.crm_sale_uid(sales_id) = auth.uid()
    and exists (
      select 1 from public.projects p
      where p.id = project_notes.project_id and p.tenant_id = project_notes.tenant_id));

drop policy if exists project_notes_update on public.project_notes;
create policy project_notes_update on public.project_notes
  for update to authenticated
  using (
    public.crm_sale_uid(sales_id) = auth.uid()
    and exists (
      select 1 from public.projects p
      where p.id = project_notes.project_id and p.tenant_id = project_notes.tenant_id))
  with check (public.crm_sale_uid(sales_id) = auth.uid());

drop policy if exists project_notes_delete on public.project_notes;
create policy project_notes_delete on public.project_notes
  for delete to authenticated
  using (
    exists (
      select 1 from public.projects p
      where p.id = project_notes.project_id and p.tenant_id = project_notes.tenant_id)
    and (
      public.crm_sale_uid(sales_id) = auth.uid()
      or public.crm_has_permission(auth.uid(), 'projects.manage', tenant_id)
      or public.crm_has_permission(auth.uid(), 'projects.delete', tenant_id)));

-- Live updates for other people looking at the same project.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'project_notes'
  ) then
    alter publication supabase_realtime add table public.project_notes;
  end if;
end $$;
