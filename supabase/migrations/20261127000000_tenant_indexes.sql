-- Migration: Add missing B-tree indexes on tenant_id across all business tables
-- Purpose: Accelerate PostgreSQL Row Level Security (RLS) evaluation from full table scans to index scans.
-- Date: 2026-11-27
-- Context: Group CRM Technical & Database Architecture Remediation

DO $$
DECLARE
    pair text[];
    pairs text[][] := ARRAY[
        ARRAY['idx_contacts_tenant_id', 'contacts'],
        ARRAY['idx_contact_notes_tenant_id', 'contact_notes'],
        ARRAY['idx_deals_tenant_id', 'deals'],
        ARRAY['idx_deal_notes_tenant_id', 'deal_notes'],
        ARRAY['idx_tasks_tenant_id', 'tasks'],
        ARRAY['idx_organizations_tenant_id', 'organizations'],
        ARRAY['idx_stage_history_tenant_id', 'stage_history'],
        ARRAY['idx_stage_transitions_tenant_id', 'stage_transitions'],
        ARRAY['idx_projects_tenant_id', 'projects'],
        ARRAY['idx_project_milestones_tenant_id', 'project_milestones'],
        ARRAY['idx_site_visits_tenant_id', 'site_visits'],
        ARRAY['idx_project_approvals_tenant_id', 'project_approvals'],
        ARRAY['idx_project_comments_tenant_id', 'project_comments'],
        ARRAY['idx_leads_tenant_id', 'leads'],
        ARRAY['idx_lead_stage_history_tenant_id', 'lead_stage_history'],
        ARRAY['idx_drive_files_tenant_id', 'drive_files'],
        ARRAY['idx_drive_folders_tenant_id', 'drive_folders'],
        ARRAY['idx_communication_preferences_tenant_id', 'communication_preferences'],
        ARRAY['idx_notification_workflows_tenant_id', 'notification_workflows'],
        ARRAY['idx_email_templates_tenant_id', 'email_templates'],
        ARRAY['idx_audit_logs_tenant_id', 'audit_logs']
    ];
BEGIN
    FOREACH pair SLICE 1 IN ARRAY pairs
    LOOP
        IF to_regclass('public.' || pair[2]) IS NOT NULL AND EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = pair[2] AND column_name = 'tenant_id'
        ) THEN
            EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I USING btree (tenant_id)', pair[1], pair[2]);
        END IF;
    END LOOP;
END $$;

-- Composite indexes for hot query paths (My Day, project tasks, and status queries)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='tasks' AND column_name='status') THEN
        CREATE INDEX IF NOT EXISTS idx_tasks_tenant_status_date ON public.tasks (tenant_id, status, due_date);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='projects' AND column_name='status') THEN
        CREATE INDEX IF NOT EXISTS idx_projects_tenant_status ON public.projects (tenant_id, status);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='leads' AND column_name='stage') THEN
        CREATE INDEX IF NOT EXISTS idx_leads_tenant_stage ON public.leads (tenant_id, stage);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='tenant_memberships' AND column_name='user_id') THEN
        CREATE INDEX IF NOT EXISTS idx_tenant_memberships_user_tenant ON public.tenant_memberships (user_id, tenant_id, status);
    END IF;
END $$;
