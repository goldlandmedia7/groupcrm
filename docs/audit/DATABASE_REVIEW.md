# Group CRM — Database Architecture, Indexing & Data Integrity Audit

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Database Engine:** PostgreSQL 16 on Supabase  

---

## 1. Schema Constraints & Foreign Key Integrity

The Group CRM schema comprises 35+ relational tables declared across `supabase/schemas/01_tables.sql`.
- **Primary Keys:** Every business table implements a surrogate key (identity `bigint` or `uuid`).
- **Foreign Keys:** Strict relational integrity enforced with `ON UPDATE CASCADE ON DELETE SET NULL` or `RESTRICT` on financial transactions (`lead_payments`, `invoices`, `quotations`).
- **Soft Deletion:** Business tables implement `archived_at timestamp with time zone` to preserve project history, lead records, and audit logs.
- **Append-Only Tables:** `audit_logs`, `meeting_events`, and `task_updates` have `UPDATE` and `DELETE` privileges permanently revoked from the `authenticated` role in `06_grants.sql`.

---

## 2. Missing Index Bottleneck & Remediation

### 2.1 The Bottleneck Finding
A comprehensive scan of `01_tables.sql` revealed that although `tenant_id` was added to 18 tables to support multi-tenancy across Goldland Contracting, Abbadi Tech, and Casavera Interiors:
- Only **1 table** (`conversations`) possessed an index on `tenant_id` (`idx_conversations_tenant_id`).
- Tables with frequent daily traffic (`contacts`, `tasks`, `projects`, `leads`, `deals`, `contact_notes`, `deal_notes`, `drive_files`, `audit_logs`) lacked B-tree indexes on `tenant_id`.
- **Performance Impact:** Because every PostgreSQL RLS policy filters rows using `WHERE private_is_member(tenant_id)` or `WHERE tenant_id = ...`, every query executed by any user forced a full sequential table scan across all tenants!

### 2.2 Indexing Remediation Migration
The remediation script was generated at:
`supabase/migrations/20261127000000_tenant_indexes.sql`

Key indexes added:
```sql
CREATE INDEX idx_contacts_tenant_id ON public.contacts USING btree (tenant_id);
CREATE INDEX idx_tasks_tenant_id ON public.tasks USING btree (tenant_id);
CREATE INDEX idx_projects_tenant_id ON public.projects USING btree (tenant_id);
CREATE INDEX idx_leads_tenant_id ON public.leads USING btree (tenant_id);
CREATE INDEX idx_deals_tenant_id ON public.deals USING btree (tenant_id);
CREATE INDEX idx_audit_logs_tenant_id ON public.audit_logs USING btree (tenant_id);

-- Composite indexes for hot query paths
CREATE INDEX idx_tasks_tenant_status_date ON public.tasks (tenant_id, status, due_date);
CREATE INDEX idx_projects_tenant_status ON public.projects (tenant_id, status);
CREATE INDEX idx_leads_tenant_stage ON public.leads (tenant_id, stage);
```

---

## 3. Views & Triggers Security Audit

- **`security_invoker = on`:** 8 of 9 views in `03_views.sql` (`activity_log`, `companies_summary`, `contacts_summary`, `deals_summary`, `pipeline_distribution`, `tasks_summary`, `stage_transition_stats`, `projects_summary`) declare `with (security_invoker = on)`. This ensures view queries execute with the caller's permissions and respect RLS.
- **`public.init_state` Exception:** `init_state` declares `with (security_invoker = off)`. Code inspection confirmed this is an intentional bootstrap design: it executes `SELECT count(sales.id) as is_initialized FROM public.sales LIMIT 1` with owner rights so unauthenticated users visiting the setup screen can verify whether an initial administrator exists without granting them read access to user records.
