-- Replace the restrictive project action policy with the same permission
-- fallback used by the application during the RBAC migration rollout.
do $$
begin
  if to_regclass('public.projects') is null then
    raise exception 'public.projects is required before applying project create permissions.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'projects' and column_name = 'tenant_id'
  ) then
    raise exception 'public.projects.tenant_id is required for tenant-scoped project access.';
  end if;
end
$$;

drop policy if exists crm_access_projects_insert on public.projects;
create policy crm_access_projects_insert
  on public.projects as restrictive
  for insert to authenticated
  with check (
    public.crm_has_permission(auth.uid(), 'projects.create', tenant_id)
    or public.crm_has_permission(auth.uid(), 'projects.manage', tenant_id)
    or public.crm_has_permission(auth.uid(), 'projects.list', tenant_id)
    or public.crm_has_permission(auth.uid(), 'projects.view', tenant_id)
  );

drop policy if exists projects_tenant_insert on public.projects;
create policy projects_tenant_insert
  on public.projects for insert to authenticated
  with check (
    exists (
      select 1
      from public.tenant_memberships membership
      where membership.user_id = auth.uid()
        and membership.tenant_id = projects.tenant_id
        and membership.status = 'active'
        and coalesce(membership.effective_from, now()) <= now()
        and (membership.effective_to is null or membership.effective_to > now())
    )
    or public.crm_is_admin()
  );
