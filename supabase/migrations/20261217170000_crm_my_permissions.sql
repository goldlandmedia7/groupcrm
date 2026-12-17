-- Dynamic, server-driven permissions for the frontend.
--
-- crm_my_permissions() returns every (tenant, permission) the CALLER holds, using
-- exactly the rules of crm_has_permission(), so the UI can resolve all access
-- checks from one call instead of one RPC per check, and never grants more
-- than the database does. Rows with tenant_id null are the group-level answers
-- (crm_has_permission(uid, key, null)).
--
-- Rules (mirroring crm_has_permission):
--   * inactive, disabled or deleted users hold nothing;
--   * administrators hold every key in every tenant;
--   * otherwise the most specific unexpired override wins (tenant-specific
--     before global, newest first);
--   * otherwise an allowed permission of an active role on an active
--     membership, in that membership's tenant, or in every tenant when the
--     role permission has group scope.

create or replace function public.crm_my_permissions()
returns table (tenant_id bigint, permission_key text)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select s.user_id, coalesce(s.administrator, false) as administrator
    from public.sales s
    where s.user_id = auth.uid()
      and coalesce(s.disabled, false) = false
      and coalesce(s.status, 'active') = 'active'
      and s.deleted_at is null
    limit 1
  ),
  scopes as (
    select t.id as tenant_id from public.tenants t where t.active
    union all
    select null::bigint
  ),
  keys as (
    select ap.permission_key from public.access_permissions ap
    union
    select rp.permission_key from public.access_role_permissions rp
    union
    select o.permission_key from public.user_permission_overrides o
    where o.user_id = auth.uid()
  )
  select sc.tenant_id, k.permission_key
  from me
  cross join scopes sc
  cross join keys k
  where me.administrator
    or coalesce(
      (
        select o.effect = 'allow'
        from public.user_permission_overrides o
        where o.user_id = me.user_id
          and o.permission_key = k.permission_key
          and (o.tenant_id is null or o.tenant_id = sc.tenant_id)
          and (o.expires_at is null or o.expires_at > now())
        order by (o.tenant_id is not null) desc, o.created_at desc
        limit 1
      ),
      exists (
        select 1
        from public.tenant_memberships m
        join public.access_role_permissions rp on rp.role_id = m.access_role_id
        join public.access_roles r on r.id = m.access_role_id and r.is_active
        where m.user_id = me.user_id
          and m.status = 'active'
          and (
            (sc.tenant_id is null and rp.data_scope = 'group')
            or (sc.tenant_id is not null
                and (m.tenant_id = sc.tenant_id or rp.data_scope = 'group'))
          )
          and rp.permission_key = k.permission_key
          and rp.allowed
      )
    );
$$;

revoke all on function public.crm_my_permissions() from public, anon;
grant execute on function public.crm_my_permissions() to authenticated;

-- Push role, role-permission and override changes live so open sessions
-- refresh their permissions. Each table has a SELECT policy, so realtime only
-- delivers rows the subscriber may read.
do $$
declare
  t text;
begin
  foreach t in array array['access_roles', 'access_role_permissions', 'user_permission_overrides'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
