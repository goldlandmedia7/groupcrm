-- Migration: Tenant isolation RLS for tenants + tenant_memberships
-- Date: 2026-12-01
-- Context: Group CRM multi-tenant security remediation.
--
-- Why
-- ---
-- `tenants` and `tenant_memberships` are the root of the tenant model: every
-- business-table policy resolves access by checking membership here. Neither
-- table had RLS enabled, so any authenticated user could read or rewrite their
-- own membership row and grant themselves access to another tenant's data.
--
-- Assumption (verified against the migration history, NOT the declarative schema)
-- -------------------------------------------------------------------------------
-- The live `tenant_memberships` keys on `user_id` (uuid = auth.users.id), as
-- evidenced by supabase/migrations/20261127000000_tenant_indexes.sql, which
-- indexes `tenant_memberships (user_id, tenant_id, status)`, and by every
-- policy in 05_policies.sql that filters on `ucm.user_id = auth.uid()`.
-- supabase/schemas/01_tables.sql still declares `sales_id` instead; that is
-- pre-existing schema drift and must be reconciled by the baseline-migration
-- task. This migration fails closed with an explicit error if `user_id` is
-- missing, rather than silently leaving the tables open.
--
-- Write access is restricted to global admins (`sales.administrator = true`)
-- plus service_role (which bypasses RLS for edge functions). Tenant-scoped
-- admins are intentionally not modelled here yet; tighten later if needed.

do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'tenant_memberships'
      and column_name = 'user_id'
  ) then
    raise exception
      'tenant_memberships.user_id is missing. Reconcile supabase/schemas/01_tables.sql (sales_id vs user_id) before applying tenant RLS.';
  end if;

  if to_regclass('public.tenants') is null then
    raise exception 'public.tenants does not exist; cannot apply tenant RLS.';
  end if;
end
$$;

-- Helpers -------------------------------------------------------------------
-- SECURITY DEFINER so membership checks bypass RLS (no recursion) and read
-- only the minimum rows. STABLE so they are evaluated once per query.
create or replace function public.crm_is_admin() returns boolean
    language sql
    stable
    security definer
    set search_path = ''
    as $$
  select exists (
    select 1
    from public.sales s
    where s.user_id = auth.uid()
      and s.administrator = true
  );
$$;

create or replace function public.crm_is_tenant_member(tid bigint) returns boolean
    language sql
    stable
    security definer
    set search_path = ''
    as $$
  select exists (
    select 1
    from public.tenant_memberships m
    where m.user_id = auth.uid()
      and m.tenant_id = tid
      and m.status = 'active'
  );
$$;

revoke all on function public.crm_is_admin() from public;
revoke all on function public.crm_is_tenant_member(bigint) from public;
grant execute on function public.crm_is_admin() to authenticated;
grant execute on function public.crm_is_tenant_member(bigint) to authenticated;

-- tenant_memberships --------------------------------------------------------
alter table public.tenant_memberships enable row level security;

-- Members can see their own row and the membership rows of tenants they belong
-- to (needed for co-worker embeds); admins can see everything.
drop policy if exists "tenant_memberships_select" on public.tenant_memberships;
create policy "tenant_memberships_select" on public.tenant_memberships
    for select to authenticated
    using (
      user_id = auth.uid()
      or public.crm_is_tenant_member(tenant_id)
      or public.crm_is_admin()
    );

-- Nobody may grant/revoke their own membership: writes are admin-only.
drop policy if exists "tenant_memberships_insert" on public.tenant_memberships;
create policy "tenant_memberships_insert" on public.tenant_memberships
    for insert to authenticated
    with check (public.crm_is_admin());

drop policy if exists "tenant_memberships_update" on public.tenant_memberships;
create policy "tenant_memberships_update" on public.tenant_memberships
    for update to authenticated
    using (public.crm_is_admin())
    with check (public.crm_is_admin());

drop policy if exists "tenant_memberships_delete" on public.tenant_memberships;
create policy "tenant_memberships_delete" on public.tenant_memberships
    for delete to authenticated
    using (public.crm_is_admin());

-- tenants -------------------------------------------------------------------
alter table public.tenants enable row level security;

-- A user sees only the tenants they are an active member of; admins see all.
drop policy if exists "tenants_select" on public.tenants;
create policy "tenants_select" on public.tenants
    for select to authenticated
    using (public.crm_is_tenant_member(id) or public.crm_is_admin());

drop policy if exists "tenants_insert" on public.tenants;
create policy "tenants_insert" on public.tenants
    for insert to authenticated
    with check (public.crm_is_admin());

drop policy if exists "tenants_update" on public.tenants;
create policy "tenants_update" on public.tenants
    for update to authenticated
    using (public.crm_is_admin())
    with check (public.crm_is_admin());

drop policy if exists "tenants_delete" on public.tenants;
create policy "tenants_delete" on public.tenants
    for delete to authenticated
    using (public.crm_is_admin());
