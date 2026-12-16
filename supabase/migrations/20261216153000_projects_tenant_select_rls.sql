-- Migration: Projects tenant SELECT RLS policy
-- Date: 2026-12-16
-- Context: Group CRM - Fix project creation RLS (403 Forbidden on POST /rest/v1/projects)
--
-- Problem: Authenticated users cannot create projects (403 Forbidden, SQLSTATE 42501)
-- despite having tenant membership and project creation permissions.
-- The existing SELECT policy uses is_admin_scope('organization') which may not
-- properly evaluate admin status. This migration adds a new SELECT policy using
-- crm_is_admin() and crm_is_tenant_member() with effective-date checks.
--
-- This migration is idempotent: uses drop policy if exists / create policy pattern.
-- It does NOT modify any existing policies, only adds a new one.
-- service_role bypasses RLS as usual; this policy applies to authenticated users only.

-- Add the projects_tenant_select policy for authenticated users
drop policy if exists "projects_tenant_select" on public.projects;
create policy "projects_tenant_select" on public.projects
    for select to authenticated
    using (
        public.crm_is_admin()
        or (exists (
            select 1 from public.tenant_memberships ucm
            where ucm.user_id = auth.uid()
              and ucm.tenant_id = projects.tenant_id
              and ucm.status = 'active'
              and ucm.effective_from <= now()
              and (ucm.effective_to is null or ucm.effective_to >= now())
        ))
    );

-- Note: Existing policies are preserved unchanged:
-- - "Enable read access for tenant members" (uses is_admin_scope)
-- - "Enable insert for admin or approved member"
-- - "Enable update for admin or approved member"
-- - "Enable delete for admin or approved member"
-- PostgREST will OR this new policy with existing select policies,
-- granting access if either condition is met.