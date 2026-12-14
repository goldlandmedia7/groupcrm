-- Ensure a default Team Chat conversation exists so crm_send_message never fails with P0002 on an empty DB.
INSERT INTO public.conversations (name, type, tenant_id)
SELECT 'Team Chat', 'channel', (SELECT id FROM public.tenants ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM public.conversations);
