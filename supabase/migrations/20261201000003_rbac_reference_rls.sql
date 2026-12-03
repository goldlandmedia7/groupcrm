-- Migration: RLS for RBAC / reference tables (roles, role_permissions, lead_sources)
-- Date: 2026-12-01
-- Context: Group CRM access-control hardening.
--
-- These were the remaining tables that could be read/written by any
-- authenticated user. Reads are scoped to the caller's tenants; all writes are
-- admin-only. service_role (edge functions) bypasses RLS as usual.
--
-- Grounded in the definitions actually shipped by the migrations (the
-- authoritative source), NOT supabase/schemas/01_tables.sql, which has drifted:
--   * roles              (2026110300..): id, name, description, organization_id
--   * role_permissions   (2026110300..): id, role_id, permission, resource, allowed
--   * lead_sources       (2026110400..): id, name, value, organization_id
--
-- `permissions` is declared in 01_tables.sql but is created by NO migration, so
-- it is intentionally left untouched here; it must be reconciled by the
-- baseline-migration task (and the private_can()/has_role() helpers in
-- 02_functions.sql reference its shape, which does not exist in the real DB).

do $$
begin
  if to_regclass('public.roles') is null then
    raise exception 'public.roles does not exist; cannot apply RBAC RLS.';
  end if;
  if to_regclass('public.role_permissions') is null then
    raise exception 'public.role_permissions does not exist; cannot apply RBAC RLS.';
  end if;
  if to_regclass('public.lead_sources') is null then
    raise exception 'public.lead_sources does not exist; cannot apply RBAC RLS.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'organizations'
      and column_name = 'tenant_id'
  ) then
    raise exception 'organizations.tenant_id is missing; cannot scope RBAC RLS.';
  end if;
end
$$;

-- Helper: is this organization in a tenant the caller is an active member of?
-- SECURITY DEFINER so it bypasses RLS on organizations/tenant_memberships and
-- only ever reveals a boolean about the caller.
create or replace function public.crm_org_in_my_tenants(oid bigint) returns boolean
    language sql
    stable
    security definer
    set search_path = ''
    as $$
  select exists (
    select 1
    from public.organizations o
    join public.tenant_memberships m on m.tenant_id = o.tenant_id
    where o.id = oid
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

revoke all on function public.crm_org_in_my_tenants(bigint) from public;
grant execute on function public.crm_org_in_my_tenants(bigint) to authenticated;

-- roles ---------------------------------------------------------------------
alter table public.roles enable row level security;

drop policy if exists "roles_select" on public.roles;
create policy "roles_select" on public.roles
    for select to authenticated
    using (public.crm_is_admin() or public.crm_org_in_my_tenants(organization_id));

drop policy if exists "roles_insert" on public.roles;
create policy "roles_insert" on public.roles
    for insert to authenticated
    with check (public.crm_is_admin());

drop policy if exists "roles_update" on public.roles;
create policy "roles_update" on public.roles
    for update to authenticated
    using (public.crm_is_admin())
    with check (public.crm_is_admin());

drop policy if exists "roles_delete" on public.roles;
create policy "roles_delete" on public.roles
    for delete to authenticated
    using (public.crm_is_admin());

-- role_permissions ----------------------------------------------------------
alter table public.role_permissions enable row level security;

-- Visible when the owning role is visible (roles RLS already scopes by tenant).
drop policy if exists "role_permissions_select" on public.role_permissions;
create policy "role_permissions_select" on public.role_permissions
    for select to authenticated
    using (
      public.crm_is_admin()
      or exists (select 1 from public.roles r where r.id = role_permissions.role_id)
    );

drop policy if exists "role_permissions_insert" on public.role_permissions;
create policy "role_permissions_insert" on public.role_permissions
    for insert to authenticated
    with check (public.crm_is_admin());

drop policy if exists "role_permissions_update" on public.role_permissions;
create policy "role_permissions_update" on public.role_permissions
    for update to authenticated
    using (public.crm_is_admin())
    with check (public.crm_is_admin());

drop policy if exists "role_permissions_delete" on public.role_permissions;
create policy "role_permissions_delete" on public.role_permissions
    for delete to authenticated
    using (public.crm_is_admin());

-- lead_sources --------------------------------------------------------------
alter table public.lead_sources enable row level security;

-- Global sources (organization_id is null) are shareable; org-specific sources
-- only within the caller's tenants.
drop policy if exists "lead_sources_select" on public.lead_sources;
create policy "lead_sources_select" on public.lead_sources
    for select to authenticated
    using (
      public.crm_is_admin()
      or organization_id is null
      or public.crm_org_in_my_tenants(organization_id)
    );

drop policy if exists "lead_sources_insert" on public.lead_sources;
create policy "lead_sources_insert" on public.lead_sources
    for insert to authenticated
    with check (public.crm_is_admin());

drop policy if exists "lead_sources_update" on public.lead_sources;
create policy "lead_sources_update" on public.lead_sources
    for update to authenticated
    using (public.crm_is_admin())
    with check (public.crm_is_admin());

drop policy if exists "lead_sources_delete" on public.lead_sources;
create policy "lead_sources_delete" on public.lead_sources
    for delete to authenticated
    using (public.crm_is_admin());
