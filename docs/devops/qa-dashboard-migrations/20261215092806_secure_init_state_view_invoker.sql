-- Recovered from the QA migration ledger: applied from the Supabase dashboard
-- on 20261215 and never committed. Kept so the repo history matches the database.

CREATE OR REPLACE VIEW public.init_state
WITH (security_invoker = true)
AS
SELECT count(id) AS is_initialized
FROM (SELECT sales.id FROM public.sales LIMIT 1) sub;

GRANT SELECT ON public.init_state TO anon, authenticated;
