-- ============================================================
-- Fix Access Control: Set administrator=true for admin user
-- ============================================================
-- Run this in your Supabase SQL editor to enable full route access.
--
-- CRITICAL: This sets administrator=true in the public.sales table.
-- Without this, canAccessProfile() resolves to "user" role instead
-- of "admin", causing "Access Restricted" on all protected routes.
-- ============================================================

-- ------------------------------------------------------------
-- Step 1: CRITICAL - Set administrator=true for ALL auth users
-- ------------------------------------------------------------
-- This is THE fix for "Access Restricted" error.
-- The 'sales' table columns: id, first_name, last_name, email, 
-- administrator, user_id, avatar, disabled
--
-- After this, crm_is_admin() returns true, and 
-- canAccessProfile() resolves to "admin" role (has "*" access).
-- After running Step 1, restart your dev server and log out/in.
--
INSERT INTO public.sales (user_id, first_name, last_name, email, administrator, disabled)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data->>'first_name', split_part(u.email, '@', 1))::text,
  COALESCE(u.raw_user_meta_data->>'last_name', '(QA)')::text,
  u.email::extensions.citext,
  true,                                        -- <--- CRITICAL: grants admin role
  false
FROM auth.users u
ON CONFLICT (user_id) DO UPDATE
SET administrator = true, disabled = false;

-- ------------------------------------------------------------
-- Step 2 (optional): Grant admin user memberships in companies
-- ------------------------------------------------------------
-- Uncomment and run if Step 1 works but you still need company
-- memberships. This step adds tenant memberships for the admin
-- user in all organizations.
--
DO $$
DECLARE
  admin_user_id uuid;
BEGIN
  -- Find the admin user we just inserted/updated
  SELECT user_id INTO admin_user_id
  FROM public.sales
  WHERE administrator = true
  LIMIT 1;

  -- Grant membership in ALL organizations
  INSERT INTO public.tenant_memberships (user_id, tenant_id, status)
  SELECT admin_user_id, id, 'active'
  FROM public.tenants
  ON CONFLICT (user_id, tenant_id) DO NOTHING;
END $$;

-- ------------------------------------------------------------
-- Step 3: Verify the fix
-- ------------------------------------------------------------
SELECT '=== Admin Sales Records ===' as info;
SELECT id, user_id, first_name, last_name, email, administrator, disabled
FROM public.sales
WHERE administrator = true;

SELECT '=== Summary ===' as info;
SELECT 'Total admin users: ' || count(*) FROM public.sales WHERE administrator = true;