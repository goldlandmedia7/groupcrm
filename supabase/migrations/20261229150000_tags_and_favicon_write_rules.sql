-- Tags and the favicon exclusion list could be changed by any signed-in person,
-- including people without contact access and people whose access has ended.
--
-- Tags are shared labels with no company column, used only on contacts:
-- * Reading is unchanged (reference data).
-- * Adding or changing a tag needs contacts.create or contacts.edit in at least
--   one of the person's companies (or group-wide).
-- * Deleting a tag affects every company, so it needs group-wide contacts.manage
--   (administrators have it).
-- The favicon list is read by get_domain_favicon and is never written by the app.

drop policy if exists "Enable insert for authenticated users only" on public.tags;
drop policy if exists "Enable update for authenticated users only" on public.tags;
drop policy if exists "Enable delete for authenticated users only" on public.tags;
drop policy if exists tags_insert on public.tags;
drop policy if exists tags_update on public.tags;
drop policy if exists tags_delete on public.tags;

create policy tags_insert on public.tags for insert to authenticated
with check (
  public.crm_has_permission((select auth.uid()), 'contacts.edit', null)
  or exists (
    select 1 from public.tenant_memberships m
    where m.user_id = (select auth.uid())
      and (public.crm_has_permission(m.user_id, 'contacts.create', m.tenant_id)
        or public.crm_has_permission(m.user_id, 'contacts.edit', m.tenant_id))
  )
);

create policy tags_update on public.tags for update to authenticated
using (
  public.crm_has_permission((select auth.uid()), 'contacts.edit', null)
  or exists (
    select 1 from public.tenant_memberships m
    where m.user_id = (select auth.uid())
      and (public.crm_has_permission(m.user_id, 'contacts.create', m.tenant_id)
        or public.crm_has_permission(m.user_id, 'contacts.edit', m.tenant_id))
  )
)
with check (
  public.crm_has_permission((select auth.uid()), 'contacts.edit', null)
  or exists (
    select 1 from public.tenant_memberships m
    where m.user_id = (select auth.uid())
      and (public.crm_has_permission(m.user_id, 'contacts.create', m.tenant_id)
        or public.crm_has_permission(m.user_id, 'contacts.edit', m.tenant_id))
  )
);

create policy tags_delete on public.tags for delete to authenticated
using (public.crm_has_permission((select auth.uid()), 'contacts.manage', null));

drop policy if exists "Enable access for authenticated users only" on public.favicons_excluded_domains;
drop policy if exists favicons_excluded_domains_read on public.favicons_excluded_domains;
create policy favicons_excluded_domains_read on public.favicons_excluded_domains
  for select to authenticated using (true);
revoke insert, update, delete, truncate on public.favicons_excluded_domains from authenticated, anon;
