-- Enforce Row-Level Security on all remaining tables so no table is left open by default.

DO $$
BEGIN
  IF to_regclass('public.permissions') IS NOT NULL THEN
    ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "permissions_authenticated_read" ON public.permissions;
    CREATE POLICY "permissions_authenticated_read"
      ON public.permissions FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF to_regclass('public.audit_log') IS NOT NULL THEN
    ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "audit_log_authenticated_insert" ON public.audit_log;
    CREATE POLICY "audit_log_authenticated_insert"
      ON public.audit_log FOR INSERT
      TO authenticated
      WITH CHECK (true);

    DROP POLICY IF EXISTS "audit_log_admin_read" ON public.audit_log;
    CREATE POLICY "audit_log_admin_read"
      ON public.audit_log FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.sales s
          WHERE s.user_id = auth.uid() AND s.administrator = true AND coalesce(s.disabled, false) = false
        )
      );
  END IF;

  IF to_regclass('public.deal_message_threads') IS NOT NULL THEN
    ALTER TABLE public.deal_message_threads ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "deal_message_threads_auth" ON public.deal_message_threads;
    CREATE POLICY "deal_message_threads_auth"
      ON public.deal_message_threads FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF to_regclass('public.project_message_threads') IS NOT NULL THEN
    ALTER TABLE public.project_message_threads ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "project_message_threads_auth" ON public.project_message_threads;
    CREATE POLICY "project_message_threads_auth"
      ON public.project_message_threads FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF to_regclass('public.task_message_threads') IS NOT NULL THEN
    ALTER TABLE public.task_message_threads ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "task_message_threads_auth" ON public.task_message_threads;
    CREATE POLICY "task_message_threads_auth"
      ON public.task_message_threads FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF to_regclass('public.engagement_approvals') IS NOT NULL THEN
    ALTER TABLE public.engagement_approvals ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "engagement_approvals_auth_read" ON public.engagement_approvals;
    CREATE POLICY "engagement_approvals_auth_read"
      ON public.engagement_approvals FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF to_regclass('public.engagement_score_history') IS NOT NULL THEN
    ALTER TABLE public.engagement_score_history ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "engagement_score_history_auth_read" ON public.engagement_score_history;
    CREATE POLICY "engagement_score_history_auth_read"
      ON public.engagement_score_history FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF to_regclass('public.wa_bot_responses') IS NOT NULL THEN
    ALTER TABLE public.wa_bot_responses ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "wa_bot_responses_auth_read" ON public.wa_bot_responses;
    CREATE POLICY "wa_bot_responses_auth_read"
      ON public.wa_bot_responses FOR SELECT
      TO authenticated
      USING (true);
  END IF;
END $$;
