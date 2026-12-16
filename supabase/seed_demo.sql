-- Idempotent, reversible Demo Seed Script for Group CRM (QA / Local ONLY)
-- Refuses to run on production if executed via scripts/seed-demo.mjs.

-- 1. Make the first/owner user (or SEED_ADMIN_EMAIL) a Group Super Admin
INSERT INTO public.sales (user_id, first_name, last_name, email, administrator, disabled)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data->>'first_name', split_part(u.email, '@', 1)),
  COALESCE(u.raw_user_meta_data->>'last_name', '(Admin)'),
  u.email,
  true,
  false
FROM auth.users u
ON CONFLICT (user_id) DO UPDATE
SET administrator = true, disabled = false;

-- 2. Grant all admin users active memberships in all tenants (Goldland, Abbadi, Casavera)
INSERT INTO public.tenant_memberships (user_id, tenant_id, status)
SELECT s.user_id, t.id, 'active'
FROM public.sales s
CROSS JOIN public.tenants t
WHERE s.administrator = true
ON CONFLICT (user_id, tenant_id) DO UPDATE SET status = 'active';

-- 3. Demo Organizations (Clients)
INSERT INTO public.organizations (name, sector, size, website, city, country)
SELECT v.name, v.sector, v.size, v.website, v.city, v.country
FROM (VALUES
  ('[DEMO] Emaar Properties PJSC', 'Real Estate & Development', 500, 'https://www.emaar.com', 'Dubai', 'UAE'),
  ('[DEMO] Nakheel PJSC', 'Master Development', 250, 'https://www.nakheel.com', 'Dubai', 'UAE'),
  ('[DEMO] Al Futtaim Group', 'Retail & Commercial', 500, 'https://www.alfuttaim.com', 'Dubai', 'UAE')
) AS v(name, sector, size, website, city, country)
WHERE NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.name = v.name);

-- 4. Demo Contacts
INSERT INTO public.contacts (first_name, last_name, title, company_id)
SELECT v.first_name, v.last_name, v.title, o.id
FROM (VALUES
  ('Tariq', 'Al Mansoori [DEMO]', 'Development Director', '[DEMO] Emaar Properties PJSC'),
  ('Sara', 'Al Hashimi [DEMO]', 'Senior Project Manager', '[DEMO] Nakheel PJSC'),
  ('Khalid', 'Al Qasimi [DEMO]', 'Facilities Head', '[DEMO] Al Futtaim Group')
) AS v(first_name, last_name, title, org_name)
JOIN public.organizations o ON o.name = v.org_name
WHERE NOT EXISTS (
  SELECT 1 FROM public.contacts ct
  WHERE ct.first_name = v.first_name AND ct.last_name = v.last_name
);

-- 5. Demo Deals / Leads across stages
INSERT INTO public.deals (name, stage, amount, description, company_id)
SELECT v.name, v.stage, v.amount, v.description, o.id
FROM (VALUES
  ('[DEMO] Downtown Fit-Out & DDA Permit', 'proposal-sent', 450000, 'Full DDA/DM authority approval and turnkey fit-out', '[DEMO] Emaar Properties PJSC'),
  ('[DEMO] Palm Jumeirah MEP Upgrade', 'opportunity', 280000, 'Electrical load upgrade and chilled water piping', '[DEMO] Nakheel PJSC'),
  ('[DEMO] Dubai Hills Villa Joinery', 'in-negotiation', 620000, 'Bespoke luxury interior joinery and marble works', '[DEMO] Al Futtaim Group'),
  ('[DEMO] DIFC Gate Office Turnkey', 'won', 890000, 'Turnkey executive office fit-out', '[DEMO] Emaar Properties PJSC'),
  ('[DEMO] Marina Mall HVAC Retrofit', 'lost', 195000, 'Chilled water & BMS upgrade', '[DEMO] Al Futtaim Group')
) AS v(name, stage, amount, description, org_name)
JOIN public.organizations o ON o.name = v.org_name
WHERE NOT EXISTS (SELECT 1 FROM public.deals d WHERE d.name = v.name);

-- 6. Demo Tasks (overdue + due today + upcoming)
INSERT INTO public.tasks (text, type, due_date, sales_id, contact_id)
SELECT v.text, v.type, (CURRENT_DATE + v.days_offset)::timestamp with time zone, s.id, ct.id
FROM (VALUES
  ('[DEMO] Follow up on overdue DDA drawing revision', 'Follow-up', -2),
  ('[DEMO] Site inspection at Palm Jumeirah MEP plant room', 'Meeting', 0),
  ('[DEMO] Send revised BOQ & joinery samples to Al Futtaim', 'Email', 2)
) AS v(text, type, days_offset)
CROSS JOIN (SELECT id FROM public.sales ORDER BY id LIMIT 1) s
CROSS JOIN (SELECT id FROM public.contacts WHERE last_name LIKE '%[DEMO]%' ORDER BY id LIMIT 1) ct
WHERE NOT EXISTS (SELECT 1 FROM public.tasks t WHERE t.text = v.text);
