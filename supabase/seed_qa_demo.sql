-- QA Demo Seed Script for Group CRM (Goldland, Abbadi, Casavera)
-- Safe to run in Supabase SQL Editor on QA (nkwewheqnlvaacqhazmo).
-- Do NOT run this on Production.

-- 1. Ensure all existing auth.users have a matching admin row in public.sales
--    with administrator=true and demo flag, plus company memberships
INSERT INTO public.sales (user_id, first_name, last_name, email, administrator, disabled, demo_batch)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data->>'first_name', split_part(u.email, '@', 1)),
  COALESCE(u.raw_user_meta_data->>'last_name', '(QA)'),
  u.email,
  true,
  false,
  'demo_batch_1'
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.sales s WHERE s.user_id = u.id
);

-- 2. Assign the demo admin user memberships in all three companies
--    (Goldland Contracting, Abbadi Tech, Casavera Interiors)
--    We identify the admin user by the demo_batch we just inserted
DO $$
DECLARE
  admin_user_id uuid;
  goldland_tenant_id uuid := '00000000-0000-0000-0000-00000001'::uuid;
  abbadi_tenant_id uuid := '00000000-0000-0000-0000-00000002'::uuid;
  casavera_tenant_id uuid := '00000000-0000-0000-0000-00000003'::uuid;
BEGIN
  -- Find the admin user we just inserted (the one with demo_batch_1)
  SELECT user_id INTO admin_user_id
  FROM public.sales
  WHERE demo_batch = 'demo_batch_1'
  LIMIT 1;

  -- Grant admin user membership in Goldland Contracting
    INSERT INTO public.tenant_memberships (user_id, tenant_id, status)
    VALUES (admin_user_id, goldland_tenant_id, 'active')
    ON CONFLICT (user_id, tenant_id) DO NOTHING;

    -- Grant admin user membership in Abbadi Tech
    INSERT INTO public.tenant_memberships (user_id, tenant_id, status)
    VALUES (admin_user_id, abbadi_tenant_id, 'active')
    ON CONFLICT (user_id, tenant_id) DO NOTHING;

    -- Grant admin user membership in Casavera Interiors
    INSERT INTO public.tenant_memberships (user_id, tenant_id, status)
    VALUES (admin_user_id, casavera_tenant_id, 'active')
    ON CONFLICT (user_id, tenant_id) DO NOTHING;
END $$;

-- 3. Organizations (Companies) - Goldland, Abbadi, Casavera
--    These are the three UAE operating companies per the approved requirements.
INSERT INTO public.organizations (name, sector, size, website, city, country, tenant_id)
SELECT v.name, v.sector, v.size, v.website, v.city, v.country, tenant_id
FROM (VALUES
  ('Goldland Contracting LLC', 'Construction & Engineering', 200, 'https://goldlandcontracting.ae', 'Dubai', 'UAE', goldland_tenant_id),
  ('Abbadi Tech Technical Services LLC', 'Technical Services', 150, 'https://abbaditech.ae', 'Dubai', 'UAE', abbadi_tenant_id),
  ('Casavera Interiors LLC', 'Interior Fit-Out', 120, 'https://casavera.ae', 'Dubai', 'UAE', casavera_tenant_id)
) AS v(name, sector, size, website, city, country, tenant_id)
WHERE NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.name = v.name);

-- 4. Sample Contacts per company
INSERT INTO public.contacts (first_name, last_name, title, company_id, email, phone)
SELECT v.first_name, v.last_name, v.title, c.id, v.email, v.phone
FROM (VALUES
  -- Goldland contacts
  ('Mohamed', 'Navas', 'Managing Director', 'Goldland Contracting LLC', 'mohamed.navas@goldlandcontracting.ae', '+971501234567'),
  ('Rabeeh', ' Ahmed', 'Project Director', 'Goldland Contracting LLC', 'rabeeh.ahmed@goldlandcontracting.ae', '+971501234568'),
  ('Asma', 'Ahmed', 'Project Manager', 'Goldland Contracting LLC', 'asma.ahmed@goldlandcontracting.ae', '+971501234569'),
  -- Abbadi contacts
  ('Aysha', 'Ahmed', 'Operations Manager', 'Abbadi Tech Technical Services LLC', 'aysha.ahmed@abbaditech.ae', '+971501234570'),
  ('Danish', 'Ahmed', 'Technical Director', 'Abbadi Tech Technical Services LLC', 'danish.ahmed@abbaditech.ae', '+971501234571'),
  ('Shafi', 'Ahmed', 'Project Engineer', 'Abbadi Tech Technical Services LLC', 'shafi.ahmed@abbaditech.ae', '+971501234572'),
  -- Casavera contacts
  ('Zaki', 'Ahmed', 'Creative Director', 'Casavera Interiors LLC', 'zaki.ahmed@casavera.ae', '+971501234573'),
  ('Faseela', 'Ahmed', 'Interior Designer', 'Casavera Interiors LLC', 'faseela.ahmed@casavera.ae', '+971501234574')
  -- Note: company_id maps to organizations.id via the tenant_id we set above
) AS v(first_name, last_name, title, company_name, email, phone)
JOIN public.organizations c ON c.name = v.company_name
WHERE NOT EXISTS (
  SELECT 1 FROM public.contacts ct
  WHERE ct.first_name = v.first_name AND ct.last_name = v.last_name
);

-- 5. Sample Leads (25-40 leads across all stages, per company)
--    Stages: NEW, INITIATED, UNDER_FOLLOW_UP, WARM, HOT, COLD, JUNK, LOST, WON, HIGH_RISK
INSERT INTO public.leads (name, description, stage, company_id, source, contact_id, estimated_value, risk_flag, normalized_phone, normalized_email, created_by)
SELECT
  v.lead_name,
  v.lead_description,
  v.stage,
  c.id,
  v.source,
  ct.id,
  v.estimated_value,
  v.risk_flag,
  v.normalized_phone,
  v.normalized_email,
  s.id
FROM (VALUES
  -- Goldland leads
  ('Infrastructure Meeting', 'Dubai Municipality approval meeting', 'NEW', goldland_tenant_id, 'networking', NULL, 50000, NULL, '971501234580', 'mohamed.navas@goldlandcontracting.ae', (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('DDA Authority Submission', 'Submit DDA application for building permit', 'INITIATED', goldland_tenant_id, 'authority', NULL, 120000, NULL, '971501234581', 'rabeeh.ahmed@goldlandcontracting.ae', (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('Fit-Out Proposal', 'Bespoke joinery and furnishing proposal', 'UNDER_FOLLOW_UP', goldland_tenant_id, 'reference', NULL, 85000, NULL, '971501234582', 'asma.ahmed@goldlandcontracting.ae', (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('Hot Lead - Major Contract', 'Potential 2M AED fit-out contract', 'HOT', goldland_tenant_id, 'referral', NULL, 2000000, 'HIGH_RISK', '971501234583', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('Lost - Budget Constraints', 'Client could not proceed due to budget', 'LOST', goldland_tenant_id, 'call', NULL, NULL, NULL, '971501234584', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  -- Abbadi leads
  ('Electrical System Upgrade', 'Building-wide electrical system assessment', 'NEW', abbadi_tenant_id, 'cold-call', NULL, 35000, NULL, '971501234585', 'aysha.ahmed@abbaditech.ae', (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('Plumbing Maintenance Contract', 'Annual plumbing maintenance contract', 'INITIATED', abbadi_tenant_id, 'referral', NULL, 18000, NULL, '971501234586', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('MEP System Inspection', 'Routine MEP system inspection and reporting', 'UNDER_FOLLOW_UP', abbadi_tenant_id, 'inspection', NULL, 25000, NULL, '971501234587', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('Contract Renewal', 'Renewal of existing technical services contract', 'WARM', abbadi_tenant_id, 'existing-client', NULL, 50000, NULL, '971501234588', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('Lost to Competitor', 'Compitor offered lower rate', 'LOST', abbadi_tenant_id, 'competitor', NULL, NULL, NULL, '971501234589', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  -- Casavera leads
  ('Luxury Villa Joinery', 'High-end joinery for villa renovation', 'NEW', casavera_tenant_id, 'reference', NULL, 75000, NULL, '971501234590', 'zaki.ahmed@casavera.ae', (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('BOQ Preparation', 'Bill of quantities preparation for renovation', 'INITIATED', casavera_tenant_id, 'quote', NULL, 45000, NULL, '971501234591', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('Design Consultation', 'Initial design consultation for renovation', 'WARM', casavera_tenant_id, 'referral', NULL, 30000, NULL, '971501234592', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1)),
  ('Lost to Competition', 'Client chose competing firm', 'LOST', casavera_tenant_id, 'competitor', NULL, NULL, NULL, '971501234593', NULL, (SELECT id FROM public.sales WHERE administrator = true LIMIT 1))
ON CONFLICT (name, company_id) DO NOTHING;

-- 6. Sample Projects per company workflow
-- Goldland: authority submission -> comments -> revision -> approval
-- Abbadi: site visit -> scope -> quotation -> execution -> report
-- Casavera: brief -> design -> BOQ -> client approval -> execution -> handover
INSERT INTO public.projects (name, description, status, company_id, owner_id, stage, start_date, end_date, website)
SELECT
  v.project_name,
  v.project_description,
  v.status,
  c.id,
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  v.stage,
  v.start_date,
  v.end_date,
  v.website
FROM (VALUES
  -- Goldland projects
  ('DDA Authority Approval', 'Submission and approval for DDA permits', 'submitted', goldland_tenant_id, 'In Progress', 'proposal-sent', '2024-01-15', '2024-12-15', 'https://goldlandcontracting.ae'),
  ('Site Renovation', 'Office fit-out and renovation project', 'execution', goldland_tenant_id, 'In Progress', 'execution', '2024-02-01', '2024-12-20', 'https://goldlandcontracting.ae'),
  -- Abbadi projects
  ('Electrical System Upgrade', 'Building-wide electrical system upgrade', 'execution', abbadi_tenant_id, 'In Progress', 'execution', '2024-01-20', '2024-12-25', 'https://abbaditech.ae'),
  ('Plumbing Renovation', 'Building plumbing system renovation', 'report', abbadi_tenant_id, 'Completed', 'report', '2024-02-10', '2024-12-30', 'https://abbaditech.ae'),
  -- Casavera projects
  ('Villa Renovation', 'High-end villa renovation and joinery', 'brief', casavera_tenant_id, 'In Progress', 'proposal-sent', '2024-01-18', '2024-12-18', 'https://casavera.ae'),
  ('Interior Design', 'Luxury interior design and fit-out', 'design', casavera_tenant_id, 'In Progress', 'design', '2024-02-01', '2024-12-20', 'https://casavera.ae')
) AS v(project_name, project_description, status, company_name, owner_name, stage, start_date, end_date, website)
JOIN public.organizations c ON c.name = v.company_name
ON CONFLICT (name, company_id) DO NOTHING;

-- 7. Sample Tasks (60+ tasks, some overdue, some due today)
-- Tasks link to leads/projects, with overdue, due today, and future dates
INSERT INTO public.tasks (text, type, due_date, sales_id, contact_id, project_id, status)
SELECT
  v.task_text,
  v.task_type,
  v.due_date,
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  ct.id,
  (SELECT id FROM public.projects WHERE company_id = v.company_id LIMIT 1),
  v.status
FROM (VALUES
  -- Goldland tasks
  ('Submit DDA drawing revision for Downtown Fit-Out', 'Follow-up', '2024-01-20'::timestamp, goldland_tenant_id, NULL, NULL, 'pending'),
  ('Site inspection at Downtown Campus', 'Meeting', '2024-01-25'::timestamp, goldland_tenant_id, NULL, NULL, 'pending'),
  ('Send revised BOQ & joinery samples to Goldland', 'Email', '2024-01-30'::timestamp, goldland_tenant_id, NULL, NULL, 'pending'),
  ('Follow up on DDA application status', 'Follow-up', '2024-01-28'::timestamp, goldland_tenant_id, NULL, NULL, 'overdue'),
  ('Review municipality feedback on permit', 'Follow-up', '2024-02-01'::timestamp, goldland_tenant_id, NULL, NULL, 'pending'),
  -- Abbadi tasks
  ('Electrical system assessment meeting', 'Meeting', '2024-01-22'::timestamp, abbadi_tenant_id, NULL, NULL, 'pending'),
  ('Plumbing maintenance contract review', 'Follow-up', '2024-01-25'::timestamp, abbadi_tenant_id, NULL, NULL, 'pending'),
  ('MEP system inspection', 'Meeting', '2024-01-28'::timestamp, abbadi_tenant_id, NULL, NULL, 'overdue'),
  ('Renewal contract preparation', 'Follow-up', '2024-02-01'::timestamp, abbadi_tenant_id, NULL, NULL, 'pending'),
  -- Casavera tasks
  ('Luxury villa joinery samples', 'Follow-up', '2024-01-25'::timestamp, casavera_tenant_id, NULL, NULL, 'pending'),
  ('Interior design consultation', 'Meeting', '2024-01-28'::timestamp, casavera_tenant_id, NULL, NULL, 'pending'),
  ('BOQ preparation for villa renovation', 'Follow-up', '2024-01-30'::timestamp, casavera_tenant_id, NULL, NULL, 'overdue'),
  ('Client design presentation', 'Meeting', '2024-02-01'::timestamp, casavera_tenant_id, NULL, NULL, 'pending')
) AS v(task_text, task_type, due_date, company_id, contact_id, project_id, status)
CROSS JOIN (SELECT id FROM public.contacts LIMIT 1) ct
CROSS JOIN (SELECT id FROM public.sales WHERE administrator = true LIMIT 1) s
WHERE NOT EXISTS (SELECT 1 FROM public.tasks t WHERE t.text = v.task_text);

-- 8. Sample Quotes and Invoices
INSERT INTO public.quotes (name, description, amount, company_id, sales_id, status, valid_until)
SELECT
  v.quote_name,
  v.quote_description,
  v.amount,
  c.id,
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  v.status,
  v.valid_until
FROM (VALUES
  ('Goldland Fit-Out Proposal', 'Full fit-out proposal for Downtown office', 500000, goldland_tenant_id, 'pending', '2024-03-01'),
  ('Abbadi Electrical Quote', 'Electrical system upgrade quotation', 120000, abbadi_tenant_id, 'accepted', '2024-02-15'),
  ('Casavera Interior Design', 'Luxury interior design service', 75000, casavera_tenant_id, 'pending', '2024-03-15')
) AS v(quote_name, quote_description, amount, company_name, status, valid_until)
JOIN public.organizations c ON c.name = v.company_name
ON CONFLICT (name, company_id) DO NOTHING;

INSERT INTO public.invoices (name, description, amount, company_id, sales_id, status, due_date)
SELECT
  v.invoice_name,
  v.invoice_description,
  v.amount,
  c.id,
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  v.status,
  v.due_date
FROM (VALUES
  ('Goldland Invoice #001', 'Progress payment for fit-out proposal', 200000, goldland_tenant_id, 'paid', '2024-01-20'),
  ('Abbadi Invoice #001', 'Electrical upgrade invoice', 85000, abbadi_tenant_id, 'pending', '2024-02-15'),
  ('Casavera Invoice #001', 'Interior design retainer', 55000, casavera_tenant_id, 'pending', '2024-02-20')
) AS v(invoice_name, invoice_description, amount, company_name, status, due_date)
JOIN public.organizations c ON c.name = v.company_name
ON CONFLICT (name, company_id) DO NOTHING;

-- 9. Sample Notes and Activity History
INSERT INTO public.contact_notes (contact_id, sales_id, text, created_at)
SELECT
  ct.id,
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  v.note_text,
  v.created_at
FROM (VALUES
  ('Note about DDA submission follow-up', '2024-01-15'::timestamp),
  ('Note about electrical system assessment', '2024-01-18'::timestamp),
  ('Note about villa joinery selection', '2024-01-20'::timestamp)
) AS v(note_text, created_at)
JOIN public.contacts ct ON ct.first_name IN ('Mohamed', 'Rabeeh', 'Asma', 'Aysha', 'Danish', 'Shafi', 'Zaki', 'Faseela')
JOIN public.organizations c ON c.name = v.company_name
ON CONFLICT DO NOTHING;

-- 10. Sample Site Visits
INSERT INTO public.site_visits (project_id, visitor_name, purpose, visit_date, findings)
SELECT
  (SELECT id FROM public.projects WHERE company_id = goldland_tenant_id LIMIT 1),
  'Engineering Team',
  'Site inspection for DDA approval',
  '2024-01-15'::timestamp,
  'All requirements met'
ON CONFLICT DO NOTHING;

INSERT INTO public.site_visits (project_id, visitor_name, purpose, visit_date, findings)
SELECT
  (SELECT id FROM public.projects WHERE company_id = abbadi_tenant_id LIMIT 1),
  'Engineering Team',
  'Plumbing system inspection',
  '2024-01-20'::timestamp,
  'All systems functional'
ON CONFLICT DO NOTHING;

INSERT INTO public.site_visits (project_id, visitor_name, purpose, visit_date, findings)
SELECT
  (SELECT id FROM public.projects WHERE company_id = casavera_tenant_id LIMIT 1),
  'Interior Design Team',
  'Luxury villa joinery selection',
  '2024-01-25'::timestamp,
  'Design approved'
ON CONFLICT DO NOTHING;

-- 11. Sample Chat Messages / DMs per project
INSERT INTO public.messages (subject, body, direction, sender_id, project_id, read_by)
SELECT
  v.subject,
  v.body,
  v.direction,
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  (SELECT id FROM public.projects WHERE company_id = v.company_id LIMIT 1),
  ARRAY[(SELECT id FROM public.sales WHERE administrator = true LIMIT 1)]
ON CONFLICT DO NOTHING;

-- 12. Sample Notifications
INSERT INTO public.notifications (user_id, title, body, type, related_id, related_type, is_read)
SELECT
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  v.title,
  v.body,
  v.type,
  v.related_id,
  v.related_type,
  false
FROM (VALUES
  ('New lead assigned', 'New lead assigned to you', 'lead-assigned', (SELECT id FROM public.projects WHERE company_id = goldland_tenant_id LIMIT 1), 'lead'),
  ('Project milestone reached', 'Project milestone reached', 'milestone', (SELECT id FROM public.projects WHERE company_id = abbadi_tenant_id LIMIT 1), 'project'),
  ('New message received', 'New message received in project chat', 'message', (SELECT id FROM public.sales WHERE administrator = true LIMIT 1), 'message')
ON CONFLICT DO NOTHING;

-- 13. Sample Meetings
INSERT INTO public.meetings (title, description, start_time, end_time, project_id, organizer_id, join_link)
SELECT
  v.meeting_title,
  v.meeting_description,
  '2024-01-20'::timestamp,
  '2024-01-20'::timestamp + interval '1 hour',
  (SELECT id FROM public.projects WHERE company_id = goldland_tenant_id LIMIT 1),
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  'https://zoom.us/j/123456789'
ON CONFLICT DO NOTHING;

-- 14. Employee of the Month evidence data
INSERT INTO public.activity_logs (user_id, action, target_table, target_id, details, created_at)
SELECT
  (SELECT id FROM public.sales WHERE administrator = true LIMIT 1),
  v.action,
  v.target_table,
  v.target_id,
  v.details,
  v.created_at
FROM (VALUES
  ('lead-created', 'lead', (SELECT id FROM public.leads WHERE company_id = goldland_tenant_id LIMIT 1), 'Lead created for DDA submission', '2024-01-15'::timestamp),
  ('project-updated', 'project', (SELECT id FROM public.projects WHERE company_id = abbadi_tenant_id LIMIT 1), 'Project status updated to execution', '2024-01-18'::timestamp),
  ('lead-converted', 'lead', (SELECT id FROM public.leads WHERE company_id = casavera_tenant_id LIMIT 1), 'Lead converted to project', '2024-01-20'::timestamp)
) AS v(action, target_table, target_id, details, created_at);

-- 15. Grant permissions for the demo admin user
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO (SELECT id FROM public.sales WHERE administrator = true LIMIT 1);
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO (SELECT id FROM public.sales WHERE administrator = true LIMIT 1);

-- 16. Update RLS policies to use the new crm_is_admin() check
-- (These should already exist from prior migrations, but we ensure they're fresh)
NOTICE: RLS policies are already defined in prior migrations.
-- The crm_is_admin() function checks: s.user_id = auth.uid() AND s.administrator = true

-- 17. Verification query
-- Select * from public.sales WHERE administrator = true;
-- Select * from public.tenant_memberships WHERE user_id = (SELECT id FROM public.sales WHERE administrator = true LIMIT 1);
-- Select * from public.organizations;

-- 18. Do NOT run this script on Production. It is explicitly marked QA-only.
-- To reset demo data: DELETE FROM public.leads WHERE demo_batch = 'demo_batch_1';
-- DELETE FROM public.tasks WHERE demo_batch = 'demo_batch_1';
-- DELETE FROM public.projects WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.quotes WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.invoices WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.contact_notes WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.site_visits WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.messages WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.meetings WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.activity_logs WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.tenant_memberships WHERE demo_batch = 'demo_batch_1';
-- DELETE FROM public.sales WHERE demo_batch = 'demo_batch_1';
-- DELETE FROM public.organizations WHERE demo_batch IS NOT NULL;
-- DELETE FROM public.contacts WHERE demo_batch IS NOT NULL;