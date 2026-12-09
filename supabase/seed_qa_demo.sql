-- QA Demo Seed Script for Group CRM (Goldland, Abbadi, Casavera)
-- Safe to run in Supabase SQL Editor on QA (nkwewheqnlvaacqhazmo).
-- Do NOT run this on Production.

-- 1. Ensure all existing auth.users have a matching admin row in public.sales
INSERT INTO public.sales (user_id, first_name, last_name, email, administrator, disabled)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data->>'first_name', split_part(u.email, '@', 1)),
  COALESCE(u.raw_user_meta_data->>'last_name', '(QA)'),
  u.email,
  true,
  false
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.sales s WHERE s.user_id = u.id
);

-- 2. Sample Organizations (Companies)
INSERT INTO public.organizations (name, sector, size, website, city, country)
SELECT v.name, v.sector, v.size, v.website, v.city, v.country
FROM (VALUES
  ('Emaar Properties PJSC', 'Real Estate & Development', 500, 'https://www.emaar.com', 'Dubai', 'UAE'),
  ('Nakheel PJSC', 'Master Development', 250, 'https://www.nakheel.com', 'Dubai', 'UAE'),
  ('Al Futtaim Group', 'Retail & Commercial', 500, 'https://www.alfuttaim.com', 'Dubai', 'UAE')
) AS v(name, sector, size, website, city, country)
WHERE NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.name = v.name);

-- 3. Sample Contacts
INSERT INTO public.contacts (first_name, last_name, title, company_id)
SELECT v.first_name, v.last_name, v.title, c.id
FROM (VALUES
  ('Tariq', 'Al Mansoori', 'Development Director', 'Emaar Properties PJSC'),
  ('Sara', 'Al Hashimi', 'Senior Project Manager', 'Nakheel PJSC'),
  ('Khalid', 'Al Qasimi', 'Facilities Head', 'Al Futtaim Group')
) AS v(first_name, last_name, title, company_name)
JOIN public.organizations c ON c.name = v.company_name
WHERE NOT EXISTS (
  SELECT 1 FROM public.contacts ct
  WHERE ct.first_name = v.first_name AND ct.last_name = v.last_name
);

-- 4. Sample Deals / Leads
INSERT INTO public.deals (name, stage, amount, description, company_id)
SELECT v.name, v.stage, v.amount, v.description, c.id
FROM (VALUES
  ('Downtown Fit-Out & DDA Permit', 'proposal-sent', 450000, 'Full DDA/DM authority approval and turnkey fit-out', 'Emaar Properties PJSC'),
  ('Palm Jumeirah MEP Upgrade', 'opportunity', 280000, 'Electrical load upgrade and chilled water piping', 'Nakheel PJSC'),
  ('Dubai Hills Villa Joinery', 'in-negotiation', 620000, 'Bespoke luxury interior joinery and marble works', 'Al Futtaim Group')
) AS v(name, stage, amount, description, company_name)
JOIN public.organizations c ON c.name = v.company_name
WHERE NOT EXISTS (SELECT 1 FROM public.deals d WHERE d.name = v.name);

-- 5. Sample Tasks (for My Day / Tasks)
INSERT INTO public.tasks (text, type, due_date, sales_id, contact_id)
SELECT v.text, v.type, (CURRENT_DATE + v.days_offset)::timestamp with time zone, s.id, ct.id
FROM (VALUES
  ('Submit DDA drawing revision for Downtown Fit-Out', 'Follow-up', 1),
  ('Site inspection at Palm Jumeirah MEP plant room', 'Meeting', 2),
  ('Send revised BOQ & joinery samples to Al Futtaim', 'Email', 3)
) AS v(text, type, days_offset)
CROSS JOIN (SELECT id FROM public.sales ORDER BY id LIMIT 1) s
CROSS JOIN (SELECT id FROM public.contacts ORDER BY id LIMIT 1) ct
WHERE NOT EXISTS (SELECT 1 FROM public.tasks t WHERE t.text = v.text);
