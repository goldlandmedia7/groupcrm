-- Align the tenant membership key and project columns with the Group CRM UI.
DO $$
DECLARE
  has_user_id boolean;
  has_sales_id boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'tenant_memberships'
      AND column_name = 'user_id'
  ) INTO has_user_id;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'tenant_memberships'
      AND column_name = 'sales_id'
  ) INTO has_sales_id;

  IF NOT has_user_id AND NOT has_sales_id THEN
    RAISE EXCEPTION 'tenant_memberships must have user_id or sales_id before migration';
  END IF;

  IF NOT has_user_id THEN
    ALTER TABLE public.tenant_memberships
      ADD COLUMN user_id uuid REFERENCES auth.users(id) ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;

  IF has_sales_id THEN
    IF EXISTS (
      SELECT 1
      FROM public.tenant_memberships membership
      LEFT JOIN public.sales sales ON sales.id = membership.sales_id
      WHERE membership.sales_id IS NOT NULL
        AND (
          sales.id IS NULL
          OR (
            membership.user_id IS NOT NULL
            AND membership.user_id <> sales.user_id
          )
        )
    ) THEN
      RAISE EXCEPTION 'tenant_memberships has sales_id rows that cannot be safely reconciled';
    END IF;

    UPDATE public.tenant_memberships membership
    SET user_id = sales.user_id
    FROM public.sales sales
    WHERE membership.sales_id = sales.id
      AND (membership.user_id IS NULL OR membership.user_id = sales.user_id);

    IF EXISTS (
      SELECT 1
      FROM public.tenant_memberships
      WHERE user_id IS NULL
    ) THEN
      RAISE EXCEPTION 'Could not map every tenant_memberships row to an auth user';
    END IF;

    ALTER TABLE public.tenant_memberships DROP COLUMN sales_id;
  END IF;

  ALTER TABLE public.tenant_memberships ALTER COLUMN user_id SET NOT NULL;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.tenant_memberships'::regclass
      AND pg_get_constraintdef(oid) = 'UNIQUE (user_id, tenant_id)'
  ) THEN
    ALTER TABLE public.tenant_memberships
      ADD CONSTRAINT tenant_memberships_user_id_tenant_id_key
      UNIQUE (user_id, tenant_id);
  END IF;
END
$$;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS reference_no text,
  ADD COLUMN IF NOT EXISTS current_stage text NOT NULL DEFAULT 'new_project',
  ADD COLUMN IF NOT EXISTS progress_percent integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS contract_value numeric(15, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS target_completion_date date,
  ADD COLUMN IF NOT EXISTS site_location text,
  ADD COLUMN IF NOT EXISTS scope_summary text,
  ADD COLUMN IF NOT EXISTS engineer_id bigint REFERENCES public.sales(id) ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS daily_logs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS noc_documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS team_members jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_status_check;

UPDATE public.projects
SET status = 'in_progress'
WHERE status = 'active';

ALTER TABLE public.projects
  ALTER COLUMN status SET DEFAULT 'in_progress';

ALTER TABLE public.projects
  ADD CONSTRAINT projects_status_check
  CHECK (status IN ('in_progress', 'on_hold', 'completed', 'delayed', 'cancelled'));
