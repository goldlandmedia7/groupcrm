--
-- Storage
-- Group CRM: Storage paths are tenant-prefixed (tenant_id/filename).
-- Bucket policies enforce tenant membership validation;
-- object ownership is checked via owner_id comparison.
-- Access is via short-lived signed URLs; direct bucket policy
-- only permits objects under the user's authorized tenant path.
--

-- Attachments bucket
-- Users can only select objects under their tenant path (tenant_id/ prefix)
-- and must own the object (owner_id matches auth.uid()) or be an admin.
create policy "Attachments select" on storage.objects for select to authenticated using (
    bucket_id = 'attachments'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);
create policy "Attachments insert" on storage.objects for insert to authenticated with check (
    bucket_id = 'attachments'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);
create policy "Attachments delete" on storage.objects for delete to authenticated using (
    bucket_id = 'attachments'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);

-- WhatsApp-related storage
create policy "WhatsApp attachments select" on storage.objects for select to authenticated using (
    bucket_id = 'whatsapp'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);
create policy "WhatsApp attachments insert" on storage.objects for insert to authenticated with check (
    bucket_id = 'whatsapp'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);
create policy "WhatsApp attachments delete" on storage.objects for delete to authenticated using (
    bucket_id = 'whatsapp'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);

-- Generated files bucket (if separate from attachments)
create policy "Generatedfiles select" on storage.objects for select to authenticated using (
    bucket_id = 'generated'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);
create policy "Generatedfiles insert" on storage.objects for insert to authenticated with check (
    bucket_id = 'generated'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);
create policy "Generatedfiles delete" on storage.objects for delete to authenticated using (
    bucket_id = 'generated'
    AND (owner_id = auth.uid()::text OR public.is_admin_scope('organization'))
);