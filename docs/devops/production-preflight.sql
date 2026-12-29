-- Production pre-flight check. READ ONLY: one SELECT that changes nothing.
--
-- Paste it into the Supabase SQL editor of the project and run it. It returns
-- counts and object names only: no customer names, messages or secrets.
-- "not there yet" means the table or column does not exist in that project, which
-- is expected before the release. See PRODUCTION_MIGRATION_PLAN.md, section 2.

with checks(n, area, item, needs, q) as (values
  -- What is installed
  (10, 'State', 'Recorded migrations', array[]::text[],
   $q$select case when to_regclass('supabase_migrations.schema_migrations') is null then 'no ledger'
      else (xpath('/row/r/text()', query_to_xml('select count(*) || '' (newest '' || coalesce(max(version), ''none'') || '')'' as r from supabase_migrations.schema_migrations', true, true, '')))[1]::text end as r$q$),
  (11, 'State', 'Extensions installed', '{}',
   $q$select string_agg(extname, ', ' order by extname) as r from pg_extension$q$),
  (12, 'State', 'Extensions needed but not available', '{}',
   $q$select coalesce(string_agg(x, ', '), 'none') as r from unnest(array['pg_cron','pg_net','http','citext','unaccent','pgcrypto','supabase_vault']) x where not exists (select 1 from pg_available_extensions e where e.name = x)$q$),
  (13, 'State', 'Release tables already present', '{}',
   $q$select coalesce(string_agg(x, ', '), 'none') as r from unnest(array['access_requests','task_recurrences','meeting_outcomes','lead_assignment_rules','deal_stage_rules','direct_calls','mfa_trusted_devices','project_notes','push_subscriptions','quotation_terms_versions','file_folders']) x where to_regclass('public.' || x) is not null$q$),
  (14, 'State', 'Database size', '{}',
   $q$select pg_size_pretty(pg_database_size(current_database())) as r$q$),

  -- Security
  (20, 'Security', 'Tables without row level security', '{}',
   $q$select coalesce(string_agg(c.relname, ', ' order by c.relname), 'none') as r from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity$q$),
  (21, 'Security', 'Views that ignore the reader''s access', '{}',
   $q$select coalesce(string_agg(c.relname, ', ' order by c.relname), 'none') as r from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and not coalesce(c.reloptions && array['security_invoker=on', 'security_invoker=true'], false)$q$),
  (22, 'Security', 'Public file buckets', '{}',
   $q$select coalesce(string_agg(id, ', ' order by id), 'none') as r from storage.buckets where public$q$),

  -- Things that stop a migration
  (30, 'Blocker', 'Departments (must be 0 while they have organization_id)', array['departments.organization_id'],
   $q$select count(*) as r from public.departments$q$),
  (31, 'Blocker', 'Duplicate quotation numbers', array['quotations.tenant_id', 'quotations.quote_number'],
   $q$select count(*) as r from (select 1 from public.quotations where quote_number is not null group by tenant_id, quote_number having count(*) > 1) x$q$),
  (32, 'Blocker', 'Duplicate invoice numbers', array['invoices.tenant_id', 'invoices.invoice_number'],
   $q$select count(*) as r from (select 1 from public.invoices where invoice_number is not null group by tenant_id, invoice_number having count(*) > 1) x$q$),
  (33, 'Blocker', 'Duplicate project references', array['projects.tenant_id', 'projects.reference_no'],
   $q$select count(*) as r from (select 1 from public.projects where reference_no is not null group by tenant_id, reference_no having count(*) > 1) x$q$),
  (34, 'Blocker', 'Leads linked to several projects', array['projects.deal_id'],
   $q$select count(*) as r from (select 1 from public.projects where deal_id is not null group by deal_id having count(*) > 1) x$q$),

  -- Row counts per company, to compare after the release
  (40, 'Rows by company', 'Contacts', array['contacts.tenant_id'],
   $q$select coalesce(string_agg(t || ': ' || c, ', ' order by t), '0') as r from (select coalesce(tenant_id::text, 'none') t, count(*) c from public.contacts group by 1) x$q$),
  (41, 'Rows by company', 'Client companies', array['organizations.tenant_id'],
   $q$select coalesce(string_agg(t || ': ' || c, ', ' order by t), '0') as r from (select coalesce(tenant_id::text, 'none') t, count(*) c from public.organizations group by 1) x$q$),
  (42, 'Rows by company', 'Leads', array['deals.tenant_id'],
   $q$select coalesce(string_agg(t || ': ' || c, ', ' order by t), '0') as r from (select coalesce(tenant_id::text, 'none') t, count(*) c from public.deals group by 1) x$q$),
  (43, 'Rows by company', 'Projects', array['projects.tenant_id'],
   $q$select coalesce(string_agg(t || ': ' || c, ', ' order by t), '0') as r from (select coalesce(tenant_id::text, 'none') t, count(*) c from public.projects group by 1) x$q$),
  (44, 'Rows by company', 'Tasks', array['tasks.tenant_id'],
   $q$select coalesce(string_agg(t || ': ' || c, ', ' order by t), '0') as r from (select coalesce(tenant_id::text, 'none') t, count(*) c from public.tasks group by 1) x$q$),
  (45, 'Rows by company', 'Quotations', array['quotations.tenant_id'],
   $q$select coalesce(string_agg(t || ': ' || c, ', ' order by t), '0') as r from (select coalesce(tenant_id::text, 'none') t, count(*) c from public.quotations group by 1) x$q$),
  (46, 'Rows by company', 'Invoices', array['invoices.tenant_id'],
   $q$select coalesce(string_agg(t || ': ' || c, ', ' order by t), '0') as r from (select coalesce(tenant_id::text, 'none') t, count(*) c from public.invoices group by 1) x$q$),
  (47, 'Rows by company', 'Messages', array['messages.id'],
   $q$select count(*) as r from public.messages$q$),
  (48, 'Rows by company', 'People', array['sales.id'],
   $q$select count(*) as r from public.sales$q$),

  -- Filed under the wrong company by the old default
  (50, 'Wrong company', 'Contact notes the release will move', array['contact_notes.tenant_id', 'contacts.tenant_id'],
   $q$select count(*) as r from public.contact_notes n join public.contacts c on c.id = n.contact_id where c.tenant_id is not null and n.tenant_id is distinct from c.tenant_id$q$),
  (51, 'Wrong company', 'Lead notes the release will move', array['deal_notes.tenant_id', 'deals.tenant_id'],
   $q$select count(*) as r from public.deal_notes n join public.deals d on d.id = n.deal_id where d.tenant_id is not null and n.tenant_id is distinct from d.tenant_id$q$),
  (52, 'Wrong company', 'Contact tasks the release will move', array['tasks.tenant_id', 'contacts.tenant_id'],
   $q$select count(*) as r from public.tasks t join public.contacts c on c.id = t.contact_id where c.tenant_id is not null and t.tenant_id is distinct from c.tenant_id$q$),
  (53, 'Wrong company', 'Contacts whose owner does not work in that company', array['contacts.tenant_id', 'tenant_memberships.user_id'],
   $q$select count(*) as r from public.contacts c join public.sales s on s.id = c.sales_id where exists (select 1 from public.tenant_memberships m where m.user_id = s.user_id) and not exists (select 1 from public.tenant_memberships m where m.user_id = s.user_id and m.tenant_id = c.tenant_id)$q$),
  (54, 'Wrong company', 'Client companies whose owner does not work in that company', array['organizations.tenant_id', 'tenant_memberships.user_id'],
   $q$select count(*) as r from public.organizations o join public.sales s on s.id = o.sales_id where exists (select 1 from public.tenant_memberships m where m.user_id = s.user_id) and not exists (select 1 from public.tenant_memberships m where m.user_id = s.user_id and m.tenant_id = o.tenant_id)$q$),
  (55, 'Wrong company', 'Leads whose owner does not work in that company', array['deals.tenant_id', 'tenant_memberships.user_id'],
   $q$select count(*) as r from public.deals d join public.sales s on s.id = d.sales_id where exists (select 1 from public.tenant_memberships m where m.user_id = s.user_id) and not exists (select 1 from public.tenant_memberships m where m.user_id = s.user_id and m.tenant_id = d.tenant_id)$q$),
  (56, 'Wrong company', 'Active people with no company', array['tenant_memberships.user_id'],
   $q$select count(*) as r from public.sales s where not coalesce(s.disabled, false) and not exists (select 1 from public.tenant_memberships m where m.user_id = s.user_id)$q$),

  -- Older files that anyone with the link can open
  (60, 'Public files', 'Contact notes with public files', array['contact_notes.attachments'],
   $q$select count(*) as r from public.contact_notes n where n.attachments::text like '%/object/public/%'$q$),
  (61, 'Public files', 'Lead notes with public files', array['deal_notes.attachments'],
   $q$select count(*) as r from public.deal_notes n where n.attachments::text like '%/object/public/%'$q$),
  (62, 'Public files', 'Chat messages with public files', array['messages.id'],
   $q$select count(*) as r from public.messages m where to_jsonb(m)::text like '%/object/public/%'$q$),
  (63, 'Public files', 'All files in public buckets', '{}',
   $q$select count(*) as r from storage.objects o join storage.buckets b on b.id = o.bucket_id where b.public$q$)
)
select area, item,
  case
    when exists (
      select 1 from unnest(needs) col
      where not exists (
        select 1 from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = split_part(col, '.', 1)
          and c.column_name = split_part(col, '.', 2))
    ) then 'not there yet'
    else coalesce((xpath('/row/r/text()', query_to_xml(q, true, true, '')))[1]::text, 'none')
  end as result
from checks
order by n;
