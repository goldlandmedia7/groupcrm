--
-- Grants
-- This file declares all grants and default privileges for the public schema.
--

-- Schema usage
grant usage on schema public to postgres;
grant usage on schema public to anon;
grant usage on schema public to authenticated;
grant usage on schema public to service_role;

-- Function grants
grant all on function public.cleanup_note_attachments() to anon;
grant all on function public.cleanup_note_attachments() to authenticated;
grant all on function public.cleanup_note_attachments() to service_role;

grant all on function public.get_avatar_for_email(text) to anon;
grant all on function public.get_avatar_for_email(text) to authenticated;
grant all on function public.get_avatar_for_email(text) to service_role;

grant all on function public.get_domain_favicon(text) to anon;
grant all on function public.get_domain_favicon(text) to authenticated;
grant all on function public.get_domain_favicon(text) to service_role;

grant all on function public.get_note_attachments_function_url() to anon;
grant all on function public.get_note_attachments_function_url() to authenticated;
grant all on function public.get_note_attachments_function_url() to service_role;

revoke all on function public.get_user_id_by_email(text) from public;
grant all on function public.get_user_id_by_email(text) to service_role;

grant all on function public.handle_company_saved() to anon;
grant all on function public.handle_company_saved() to authenticated;
grant all on function public.handle_company_saved() to service_role;

grant all on function public.handle_contact_note_created_or_updated() to anon;
grant all on function public.handle_contact_note_created_or_updated() to authenticated;
grant all on function public.handle_contact_note_created_or_updated() to service_role;

grant all on function public.handle_contact_saved() to anon;
grant all on function public.handle_contact_saved() to authenticated;
grant all on function public.handle_contact_saved() to service_role;

grant all on function public.handle_new_user() to anon;
grant all on function public.handle_new_user() to authenticated;
grant all on function public.handle_new_user() to service_role;

grant all on function public.handle_update_user() to anon;
grant all on function public.handle_update_user() to authenticated;
grant all on function public.handle_update_user() to service_role;

-- is_admin() retained for break-glass admin checks but does NOT grant business data access.
-- All tenant data access is via is_admin_scope('organization') RLS policies.
grant all on function public.is_admin() to service_role;

grant all on function public.lowercase_email_jsonb() to anon;
grant all on function public.lowercase_email_jsonb() to authenticated;
grant all on function public.lowercase_email_jsonb() to service_role;

grant all on function public.merge_contacts(bigint, bigint) to anon;
grant all on function public.merge_contacts(bigint, bigint) to authenticated;
grant all on function public.merge_contacts(bigint, bigint) to service_role;

grant all on function public.set_sales_id_default() to anon;
grant all on function public.set_sales_id_default() to authenticated;
grant all on function public.set_sales_id_default() to service_role;

-- Table grants
-- Anonymous access revoked from all business tables.
-- RLS policies on each table enforce tenant-membership-based access.
-- Only service_role has full permissions; authenticated users are restricted
-- to records matching their active tenant memberships.
-- Favicons excluded domains is public reference data; anon access retained.
grant all on table public.organizations to service_role;
grant all on table public.organizations to authenticated;
revoke all on table public.organizations from anon;

grant all on table public.departments to service_role;
grant all on table public.departments to authenticated;
revoke all on table public.departments from anon;

grant all on table public.roles to service_role;
grant all on table public.roles to authenticated;
revoke all on table public.roles from anon;

grant all on table public.role_permissions to service_role;
grant all on table public.role_permissions to authenticated;
revoke all on table public.role_permissions from anon;

grant all on table public.user_company_memberships to service_role;
revoke all on table public.user_company_memberships from authenticated;

grant all on table public.contacts to service_role;
grant all on table public.contacts to authenticated;
revoke all on table public.contacts from anon;

grant all on table public.contact_notes to service_role;
grant all on table public.contact_notes to authenticated;
revoke all on table public.contact_notes from anon;

grant all on table public.deals to service_role;
grant all on table public.deals to authenticated;
revoke all on table public.deals from anon;

grant all on table public.deal_notes to service_role;
grant all on table public.deal_notes to authenticated;
revoke all on table public.deal_notes from anon;

grant all on table public.sales to service_role;
grant all on table public.sales to authenticated;
revoke all on table public.sales from anon;

grant all on table public.tags to service_role;
grant all on table public.tags to authenticated;
revoke all on table public.tags from anon;

grant all on table public.tasks to service_role;
grant all on table public.tasks to authenticated;
revoke all on table public.tasks from anon;

grant all on table public.conversations to service_role;
grant all on table public.conversations to authenticated;
revoke all on table public.conversations from anon;

grant all on table public.conversation_members to service_role;
grant all on table public.conversation_members to authenticated;
revoke all on table public.conversation_members from anon;

grant all on table public.messages to service_role;
grant all on table public.messages to authenticated;
revoke all on table public.messages from anon;

grant all on table public.message_links to service_role;
grant all on table public.message_links to authenticated;
revoke all on table public.message_links from anon;

grant all on table public.issue_threads to service_role;
grant all on table public.issue_threads to authenticated;
revoke all on table public.issue_threads from anon;

grant all on table public.configuration to service_role;
grant all on table public.configuration to authenticated;
revoke all on table public.configuration from anon;

grant all on table public.favicons_excluded_domains to anon;
grant all on table public.favicons_excluded_domains to authenticated;
grant all on table public.favicons_excluded_domains to service_role;

revoke all on table public.user_invitations from anon, authenticated;
grant all on table public.user_invitations to service_role;

-- View grants
-- View grants (tenant-data views require active membership; anon access restricted)
grant all on table public.activity_log to authenticated;
grant all on table public.activity_log to service_role;
revoke all on table public.activity_log from anon;

grant all on table public.companies_summary to authenticated;
grant all on table public.companies_summary to service_role;
revoke all on table public.companies_summary from anon;

grant all on table public.contacts_summary to authenticated;
grant all on table public.contacts_summary to service_role;
revoke all on table public.contacts_summary from anon;

grant all on table public.init_state to anon;
grant all on table public.init_state to authenticated;
grant all on table public.init_state to service_role;
-- Sequence grants: companies_id_seq was renamed to organizations_id_seq during table rename
-- Old grants for companies_id_seq have been removed; use organizations_id_seq below

grant all on sequence public."contactNotes_id_seq" to anon;
grant all on sequence public."contactNotes_id_seq" to authenticated;
grant all on sequence public."contactNotes_id_seq" to service_role;

grant all on sequence public.contacts_id_seq to anon;
grant all on sequence public.contacts_id_seq to authenticated;
grant all on sequence public.contacts_id_seq to service_role;

grant all on sequence public."dealNotes_id_seq" to anon;
grant all on sequence public."dealNotes_id_seq" to authenticated;
grant all on sequence public."dealNotes_id_seq" to service_role;

grant all on sequence public.deals_id_seq to anon;
grant all on sequence public.deals_id_seq to authenticated;
grant all on sequence public.deals_id_seq to service_role;

grant all on sequence public.organizations_id_seq to anon;
grant all on sequence public.organizations_id_seq to authenticated;
grant all on sequence public.organizations_id_seq to service_role;

grant all on sequence public.departments_id_seq to anon;
grant all on sequence public.departments_id_seq to authenticated;
grant all on sequence public.departments_id_seq to service_role;

grant all on sequence public.roles_id_seq to anon;
grant all on sequence public.roles_id_seq to authenticated;
grant all on sequence public.roles_id_seq to service_role;

grant all on sequence public.role_permissions_id_seq to anon;
grant all on sequence public.role_permissions_id_seq to authenticated;
grant all on sequence public.role_permissions_id_seq to service_role;

grant all on sequence public.user_company_memberships_id_seq to anon;
grant all on sequence public.user_company_memberships_id_seq to authenticated;
grant all on sequence public.user_company_memberships_id_seq to service_role;

-- No default privileges: every new table, view, sequence or function must
-- declare its grants explicitly in the migration that creates it.
