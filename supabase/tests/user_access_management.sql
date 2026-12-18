-- Structural and privilege invariants for User & Access Management V1.
-- Run against a migrated local Supabase database.
BEGIN;

SELECT plan(1);

DO $$
DECLARE
  required_tables text[] := ARRAY[
    'access_permissions', 'access_roles', 'access_role_permissions',
    'user_permission_overrides', 'user_access_audit_events'
  ];
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY required_tables LOOP
    IF to_regclass(format('public.%I', table_name)) IS NULL THEN
      RAISE EXCEPTION 'Missing required access table: %', table_name;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'tenant_memberships_one_default_idx'
  ) THEN
    RAISE EXCEPTION 'Default-company uniqueness index is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'crm_has_permission'
      AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
  ) THEN
    RAISE EXCEPTION 'Permission decision function must be SECURITY DEFINER with empty search_path';
  END IF;

  IF has_function_privilege('authenticated', 'public.crm_assign_user_access(uuid,uuid,bigint,bigint[],bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated clients must not call privileged membership mutation directly';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.crm_assign_user_access(uuid,uuid,bigint,bigint[],bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Edge Function service role is missing membership mutation permission';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.access_role_permissions rp
    JOIN public.access_roles r ON r.id = rp.role_id
    JOIN public.access_permissions p ON p.permission_key = rp.permission_key
    WHERE r.is_system AND r.role_key NOT IN ('super_admin','company_admin')
      AND rp.allowed AND p.action IN ('delete','manage')
  ) THEN
    RAISE EXCEPTION 'Default non-administrator role grants destructive/manage actions';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.access_role_permissions rp
    JOIN public.access_roles r ON r.id = rp.role_id
    WHERE r.role_key = 'viewer' AND rp.permission_key = 'contacts.show' AND rp.allowed
  ) OR EXISTS (
    SELECT 1 FROM public.access_role_permissions rp
    JOIN public.access_roles r ON r.id = rp.role_id
    WHERE r.role_key = 'viewer' AND rp.permission_key = 'contacts.create' AND rp.allowed
  ) THEN
    RAISE EXCEPTION 'Viewer role must remain read-only';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'user_access_audit_events' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Access audit must have row-level security enabled';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p
    WHERE p.polrelid = 'public.contacts'::regclass
      AND p.polname = 'crm_access_contacts_select' AND NOT p.polpermissive
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policy p
    WHERE p.polrelid = 'public.projects'::regclass
      AND p.polname = 'crm_access_projects_update' AND NOT p.polpermissive
  ) THEN
    RAISE EXCEPTION 'Core tenant tables must have restrictive action policies';
  END IF;
END
$$;

-- Each DO block above raises on a broken invariant, which fails this file.
SELECT pass('User access structural checks passed');
SELECT * FROM finish();
ROLLBACK;
