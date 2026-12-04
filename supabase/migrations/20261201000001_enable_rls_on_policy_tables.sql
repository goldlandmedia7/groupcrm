-- Migration: Enable RLS on every table that already defines policies
-- Date: 2026-12-01
-- Context: Group CRM multi-tenant security remediation.
--
-- A CREATE POLICY is inert until the table has ROW LEVEL SECURITY enabled.
-- These tables already define tenant-scoped policies in
-- supabase/schemas/05_policies.sql, but RLS was never enabled on them, so
-- the policies (and multi-tenant isolation) never applied. This migration
-- turns the existing policies on.
--
-- `if exists` keeps this replayable on databases where some feature tables
-- were created out-of-band and are missing from the migration history.
--
-- Intentionally NOT covered here (they have no policies yet and need real
-- policy design before enabling, otherwise the deny-by-default would lock
-- everyone out): roles, permissions, role_permissions, lead_sources,
-- audit_log, the *_message_threads tables, wa_bot_responses, wa_audit_log,
-- engagement_approvals, engagement_audit_log, engagement_score_history,
-- ai_prompt_injection_log.
--
-- tenants and tenant_memberships are handled separately (with their policies)
-- in 20261201000002_tenant_isolation_rls.sql.

-- Messenger / collaboration
alter table if exists public.conversations enable row level security;
alter table if exists public.conversation_members enable row level security;
alter table if exists public.messages enable row level security;
alter table if exists public.message_links enable row level security;
alter table if exists public.issue_threads enable row level security;
alter table if exists public.task_comments enable row level security;
alter table if exists public.task_events enable row level security;

-- Projects
alter table if exists public.projects enable row level security;
alter table if exists public.project_milestones enable row level security;
alter table if exists public.project_approvals enable row level security;
alter table if exists public.project_comments enable row level security;
alter table if exists public.site_visits enable row level security;

-- Leads and stage transitions
alter table if exists public.leads enable row level security;
alter table if exists public.lead_stage_history enable row level security;
alter table if exists public.stage_history enable row level security;
alter table if exists public.stage_transitions enable row level security;

-- Notifications and communication preferences
alter table if exists public.communication_preferences enable row level security;
alter table if exists public.notification_workflows enable row level security;
alter table if exists public.email_templates enable row level security;

-- WhatsApp
alter table if exists public.wa_bot_conversations enable row level security;
alter table if exists public.wa_bot_keywords enable row level security;
alter table if exists public.wa_consent enable row level security;
alter table if exists public.wa_id_mappings enable row level security;
alter table if exists public.wa_message_status enable row level security;
alter table if exists public.wa_sessions enable row level security;
alter table if exists public.wa_templates enable row level security;

-- Drive
alter table if exists public.drive_bucket_config enable row level security;
alter table if exists public.drive_file_versions enable row level security;
alter table if exists public.drive_files enable row level security;
alter table if exists public.drive_folders enable row level security;
alter table if exists public.drive_share_links enable row level security;
alter table if exists public.drive_shared_drives enable row level security;

-- AI
alter table if exists public.ai_conversations enable row level security;
alter table if exists public.ai_model_config enable row level security;
alter table if exists public.ai_prompt_templates enable row level security;
alter table if exists public.ai_queries enable row level security;
alter table if exists public.ai_response_cache enable row level security;

-- Engagement
alter table if exists public.engagement_config enable row level security;
alter table if exists public.engagement_evidence enable row level security;
alter table if exists public.engagement_scores enable row level security;
