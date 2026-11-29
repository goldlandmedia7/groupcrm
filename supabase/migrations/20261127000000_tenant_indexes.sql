-- Migration: Add missing B-tree indexes on tenant_id across all business tables
-- Purpose: Accelerate PostgreSQL Row Level Security (RLS) evaluation from full table scans to index scans.
-- Date: 2026-11-27
-- Context: Group CRM Technical & Database Architecture Remediation

create index if not exists idx_contacts_tenant_id on public.contacts using btree (tenant_id);
create index if not exists idx_contact_notes_tenant_id on public.contact_notes using btree (tenant_id);
create index if not exists idx_deals_tenant_id on public.deals using btree (tenant_id);
create index if not exists idx_deal_notes_tenant_id on public.deal_notes using btree (tenant_id);
create index if not exists idx_tasks_tenant_id on public.tasks using btree (tenant_id);
create index if not exists idx_organizations_tenant_id on public.organizations using btree (tenant_id);
create index if not exists idx_stage_history_tenant_id on public.stage_history using btree (tenant_id);
create index if not exists idx_stage_transitions_tenant_id on public.stage_transitions using btree (tenant_id);
create index if not exists idx_projects_tenant_id on public.projects using btree (tenant_id);
create index if not exists idx_project_milestones_tenant_id on public.project_milestones using btree (tenant_id);
create index if not exists idx_site_visits_tenant_id on public.site_visits using btree (tenant_id);
create index if not exists idx_project_approvals_tenant_id on public.project_approvals using btree (tenant_id);
create index if not exists idx_project_comments_tenant_id on public.project_comments using btree (tenant_id);
create index if not exists idx_leads_tenant_id on public.leads using btree (tenant_id);
create index if not exists idx_lead_stage_history_tenant_id on public.lead_stage_history using btree (tenant_id);
create index if not exists idx_drive_files_tenant_id on public.drive_files using btree (tenant_id);
create index if not exists idx_drive_folders_tenant_id on public.drive_folders using btree (tenant_id);
create index if not exists idx_communication_preferences_tenant_id on public.communication_preferences using btree (tenant_id);
create index if not exists idx_notification_workflows_tenant_id on public.notification_workflows using btree (tenant_id);
create index if not exists idx_email_templates_tenant_id on public.email_templates using btree (tenant_id);
create index if not exists idx_audit_logs_tenant_id on public.audit_logs using btree (tenant_id);

-- Composite indexes for hot query paths (My Day, project tasks, and status queries)
create index if not exists idx_tasks_tenant_status_date on public.tasks (tenant_id, status, due_date);
create index if not exists idx_projects_tenant_status on public.projects (tenant_id, status);
create index if not exists idx_leads_tenant_stage on public.leads (tenant_id, stage);
create index if not exists idx_tenant_memberships_user_tenant on public.tenant_memberships (user_id, tenant_id, status);
