-- Meeting admission repair.
--
-- 1. One invitation per (meeting, internal user), so meeting-invite can use
--    an idempotent ON CONFLICT DO NOTHING. NULL user_ids (guests) never
--    conflict. Fails loudly if duplicates exist; never deletes data.
-- 2. Codifies the meetings / meeting_participants RLS policies that exist in
--    QA but were never captured in a migration. Each policy is created only
--    when missing, so environments that already have it are unchanged.
--
-- Hand-written (local Docker unavailable for `supabase db diff`); kept in
-- sync with supabase/schemas/01_tables.sql and 05_policies.sql.

do $$
begin
  if exists (
    select 1 from public.meeting_participants
    where user_id is not null
    group by meeting_id, user_id
    having count(*) > 1
  ) then
    raise exception 'meeting_participants has duplicate (meeting_id, user_id) rows; resolve them before applying this migration';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.meeting_participants'::regclass
      and conname = 'meeting_participants_meeting_user_key'
  ) then
    alter table public.meeting_participants
      add constraint meeting_participants_meeting_user_key unique (meeting_id, user_id);
  end if;
end;
$$;

alter table public.meetings enable row level security;
alter table public.meeting_participants enable row level security;

do $$
begin
  if not exists (select 1 from pg_policy where polrelid = 'public.meetings'::regclass and polname = 'meetings_tenant_read') then
    create policy "meetings_tenant_read" on public.meetings for select to authenticated using (
      public.crm_is_admin() or host_id = (select auth.uid())
      or (public.crm_is_tenant_member(tenant_id) and (
        public.crm_has_permission((select auth.uid()), 'meetings.list', tenant_id)
        or public.crm_has_permission((select auth.uid()), 'meetings.view', tenant_id)
        or public.crm_has_permission((select auth.uid()), 'meetings.show', tenant_id))));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.meetings'::regclass and polname = 'meetings_insert') then
    create policy "meetings_insert" on public.meetings for insert to authenticated with check (
      public.crm_is_admin()
      or (public.crm_is_tenant_member(tenant_id) and public.crm_has_permission((select auth.uid()), 'meetings.create', tenant_id)));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.meetings'::regclass and polname = 'meetings_update') then
    create policy "meetings_update" on public.meetings for update to authenticated using (
      public.crm_is_admin() or host_id = (select auth.uid())
      or (public.crm_is_tenant_member(tenant_id) and public.crm_has_permission((select auth.uid()), 'meetings.edit', tenant_id))
    ) with check (
      public.crm_is_admin()
      or (public.crm_is_tenant_member(tenant_id) and (host_id = (select auth.uid()) or public.crm_has_permission((select auth.uid()), 'meetings.edit', tenant_id))));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.meetings'::regclass and polname = 'meetings_delete') then
    create policy "meetings_delete" on public.meetings for delete to authenticated using (
      public.crm_is_admin()
      or (public.crm_is_tenant_member(tenant_id) and public.crm_has_permission((select auth.uid()), 'meetings.delete', tenant_id)));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.meeting_participants'::regclass and polname = 'meeting_participants_read') then
    create policy "meeting_participants_read" on public.meeting_participants for select to authenticated using (
      user_id = (select auth.uid()) or public.crm_is_admin()
      or exists (select 1 from public.meetings m where m.id = meeting_participants.meeting_id and (
        m.host_id = (select auth.uid())
        or (public.crm_is_tenant_member(m.tenant_id) and (
          public.crm_has_permission((select auth.uid()), 'meetings.list', m.tenant_id)
          or public.crm_has_permission((select auth.uid()), 'meetings.view', m.tenant_id)
          or public.crm_has_permission((select auth.uid()), 'meetings.show', m.tenant_id))))));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.meeting_participants'::regclass and polname = 'meeting_participants_insert') then
    create policy "meeting_participants_insert" on public.meeting_participants for insert to authenticated with check (
      public.crm_is_admin()
      or exists (select 1 from public.meetings m where m.id = meeting_participants.meeting_id and (
        m.host_id = (select auth.uid()) or public.crm_has_permission((select auth.uid()), 'meetings.edit', m.tenant_id))));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.meeting_participants'::regclass and polname = 'meeting_participants_update') then
    create policy "meeting_participants_update" on public.meeting_participants for update to authenticated using (
      public.crm_is_admin()
      or exists (select 1 from public.meetings m where m.id = meeting_participants.meeting_id and (
        m.host_id = (select auth.uid()) or public.crm_has_permission((select auth.uid()), 'meetings.edit', m.tenant_id)))
    ) with check (
      public.crm_is_admin()
      or exists (select 1 from public.meetings m where m.id = meeting_participants.meeting_id and (
        m.host_id = (select auth.uid()) or public.crm_has_permission((select auth.uid()), 'meetings.edit', m.tenant_id))));
  end if;

  if not exists (select 1 from pg_policy where polrelid = 'public.meeting_participants'::regclass and polname = 'meeting_participants_delete') then
    create policy "meeting_participants_delete" on public.meeting_participants for delete to authenticated using (
      public.crm_is_admin()
      or exists (select 1 from public.meetings m where m.id = meeting_participants.meeting_id and (
        m.host_id = (select auth.uid()) or public.crm_has_permission((select auth.uid()), 'meetings.edit', m.tenant_id))));
  end if;
end;
$$;
