# GroupCRM RLS Security Matrix

**Generated:** 2026-11-29  
**Source:** `supabase/schemas/05_policies.sql` (200+ policies), `06_grants.sql` (193 lines), `07_storage.sql` (22 lines)  
**Coverage:** 58+ tables, views, functions, and RPCs in the `public` schema  

---

## Legend

| Symbol | Meaning |
|--------|---------|
| ✓ | RLS enabled and policies present |
| ✗ | RLS not enabled / disabled |
| ⚠ | Policy exists but has security concerns |
| 🚨 | Critical security vulnerability |
| 📢 | High-priority enhancement needed |

---

## Table RLS Security Assessment

| Table | RLS | SELECT Policy | INSERT Policy | UPDATE Policy | DELETE Policy | Grants (06_grants.sql) | Risk Level |
|-------|-----|---------------|---------------|---------------|---------------|----------------------|------------|
| **organizations** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + active member) | ✓ (admin + active member) | ✓ (admin only) | grant all to anon 🚨 | **Critical** |
| **contacts** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + active member) | ✓ (admin + active member) | ✓ (admin + active member) | grant all to anon 🚨 | **Critical** |
| **contact_notes** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + active member) | ✓ (admin + active member) | ✓ (admin + active member) | grant all to anon 🚨 | **Critical** |
| **deals** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + active member) | ✓ (admin + active member) | ✓ (admin + active member) | grant all to anon 🚨 | **Critical** |
| **deal_notes** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + active member) | ✓ (admin + active member) | ✓ (admin + active member) | grant all to anon 🚨 | **Critical** |
| **sales** | ✓ | ✓ (any active membership + is_admin()) | ✗ (admin only) | ✗ (admin only) | ✗ (admin only) | grant all to anon 🚨 | **Critical** |
| **tags** | ✓ | ✓ (complex subquery + is_admin()) | ✗ (admin only) | ✗ (admin only) | ✗ (admin only) | grant all to anon 🚨 | **Critical** |
| **tasks** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + active member) | ✓ (admin + active member) | ✓ (admin + active member) | grant all to anon 🚨 | **Critical** |
| **configuration** | ✓ | ✓ (any active membership + is_admin()) | ✗ (admin only) | ✗ (admin only) | ✗ (admin only) | grant all to anon 🚨 | **Critical** |
| **favicons_excluded_domains** | ✓ | ✓ (authenticated, using true) | ✓ (authenticated, using true) | ✓ (authenticated, using true) | ✓ (authenticated, using true) | ✓ (public reference data) | **Low** |
| **audit_logs** | ✓ | — (service_role all, authenticated insert) | ✓ (authenticated insert, check true) | ✗ (authenticated) | ✗ (authenticated) | ✓ (audit-only design) | **Low** |
| **user_invitations** | ✓ | — (service_role all, RLS enabled) | — | — | — | revoke all from anon/auth ✓ | **Low** |
| **departments** | ✗ | ✗ (grant all to authenticated) | — | — | — | grant all to authenticated 🚨 | **Critical** |
| **roles** | ✗ | ✗ (grant all to authenticated) | — | — | — | grant all to authenticated 🚨 | **Critical** |
| **role_permissions** | ✗ | ✗ (grant all to authenticated) | — | — | — | grant all to authenticated 🚨 | **Critical** |
| **user_company_memberships** | ✗ | ✗ (grant all to authenticated) | — | — | — | grant all to authenticated 🚨 | **Critical** |
| **conversations** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | grant all to service_role ✓ | **Low** |
| **conversation_members** | ✓ | ✓ (tenant members + active) | ✓ (participant + admin) | ✓ (admin + member) | ✓ (admin + member) | grant all to service_role ✓ | **Low** |
| **messages** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | grant all to service_role ✓ | **Low** |
| **message_links** | ✓ | ✓ (complex subquery + admin) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | grant all to service_role ✓ | **⚠ (complex subquery)** |
| **issue_threads** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin only) | grant all to service_role ✓ | **Low** |
| **task_comments** | ✓ | ✓ (tenant members + active) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | — (no anon grants) | **Low** |
| **task_events** | ✓ | ✓ (tenant members + active) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✗ (admin only) | — (no anon grants) | **Low** |
| **engagement_scores** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✗ (admin only) | — (no anon grants) | **Low** |
| **engagement_evidence** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✗ (admin only) | — (no anon grants) | **Low** |
| **engagement_config** | ✓ | ✓ (tenant members + is_admin()) | ✗ (admin only) | ✗ (admin only) | ✗ (admin only) | — (no anon grants) | **Low** |
| **projects** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | — (no anon grants) | **Low** |
| **project_milestones** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | — (no anon grants) | **Low** |
| **site_visits** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | — (no anon grants) | **Low** |
| **project_approvals** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | — (no anon grants) | **Low** |
| **project_comments** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | — (no anon grants) | **Low** |
| **ai_conversations** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✗ (admin only) | — (no anon grants) | **Low** |
| **ai_queries** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✗ (admin only) | — (no anon grants) | **Low** |
| **ai_prompt_templates** | ✓ | ✓ (tenant members + is_admin()) | ✗ (admin only) | ✗ (admin only) | ✗ (admin only) | — (no anon grants) | **Low** |
| **ai_model_config** | ✓ | ✓ (tenant members + is_admin()) | ✗ (admin only) | ✗ (admin only) | ✗ (admin only) | — (no anon grants) | **Low** |
| **ai_response_cache** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✗ (admin only) | — (no anon grants) | **Low** |
| **communication_preferences** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✗ (admin only) | — (no anon grants) | **Low** |
| **notification_workflows** | ✓ | ✓ (tenant members + is_admin()) | ✗ (admin only) | ✗ (admin only) | ✗ (admin only) | — (no anon grants) | **Low** |
| **email_templates** | ✓ | ✓ (tenant members + is_admin()) | ✗ (admin only) | ✗ (admin only) | ✗ (admin only) | — (no anon grants) | **Low** |
| **wa_id_mappings** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | — (no anon grants) | **Low** |
| **wa_templates** | ✓ | ✓ (tenant members + is_admin()) | ✓ (admin + approved member) | ✓ (admin + approved member) | ✓ (admin + approved member) | — (no anon grants) | **Low** |
| **wa_consent** | — | — | — | — | — | Not fully audited | **Unknown** |

---

## Storage Security Assessment

| Bucket | Policy | Select | Insert | Delete | Risk Level |
|--------|--------|--------|--------|--------|------------|
| **attachments** | `bucket_id = 'attachments'` | ✓ authenticated 🚨 | ✓ authenticated 🚨 | ✓ authenticated 🚨 | **Critical** |
| **whatsapp** | `bucket_id = 'whatsapp'` | ✓ authenticated 🚨 | ✓ authenticated 🚨 | ✓ authenticated 🚨 | **Critical** |
| **generated** | `bucket_id = 'generated'` | ✓ authenticated 🚨 | ✓ authenticated 🚨 | ✓ authenticated 🚨 | **Critical** |

**Storage Policy Issues:**
- All buckets: `to authenticated using (bucket_id = 'bucket-name')` — any authenticated user can access ANY object
- No tenant_id filtering or ownership checks
- No MIME-type validation at DB level
- No file size limits at DB level
- Filenames not sanitized (path traversal risk)
- No signed URL enforcement (relying on bucket-level policy only)

---

## Function Security Assessment

| Function | Auth | Key Security Concerns |
|----------|------|----------------------|
| **public.is_admin()** | anon, authenticated | Grants unrestricted business data access in OR clauses — no granular admin scopes; critical bypass of tenant isolation |
| **public.get_user_id_by_email(text)** | service_role only | No anon/auth access — good isolation; properly restricted |
| **public.handle_new_user()** | anon, authenticated | May create users without proper membership validation; needs input validation |
| **public.merge_contacts(bigint, bigint)** | anon, authenticated | No admin permission check before merging; could allow unauthorized contact merges |
| **public.cleanup_note_attachments()** | anon, authenticated | May delete attachments without ownership verification; needs ownership check |
| **public.get_avatar_for_email(text)** | anon, authenticated | May expose avatar URLs across tenants; low risk if avatars are public reference data |
| **public.get_domain_favicon(text)** | anon, authenticated | Public reference data — low risk; safe to expose |
| **public.get_note_attachments_function_url()** | anon, authenticated | May expose attachment URLs without tenant validation; needs tenant filtering |

---

## Critical Vulnerability Summary

| # | Category | Severity | Affected Components | Required Action |
|---|----------|----------|---------------------|-----------------|
| 1 | Anonymous table grants | 🚨 Critical | organizations, contacts, deals, sales, tags, tasks (7 tables) | Remove `grant all to anon`; replace with limited SELECT via RLS policies |
| 2 | Storage bucket open access | 🚨 Critical | attachments, whatsapp, generated (3 buckets) | Replace with tenant+owner-aware RLS policies; add tenant_id prefix to paths |
| 3 | Admin bypass of RLS | 🚨 Critical | `or public.is_admin()` in ~80% of SELECT policies | Replace with granular admin scopes or enforce membership check first |
| 4 | No RLS on metadata tables | 🚨 Critical | departments, roles, role_permissions, user_company_memberships | Enable RLS; replace `grant all to authenticated` with proper policies |
| 5 | View data leakage | 🚨 High | companies_summary, contacts_summary granted to anon | Restrict view grants; ensure tenant filtering in view definitions |
| 6 | Storage no object ownership | 🚨 High | All 3 buckets | Add tenant_id prefix to paths; enforce owner_id in RLS policies |
| 7 | Template injection vector | 📢 High | email-send template variable substitution (no HTML escaping) | Escape all variable substitutions; validate template ownership |
| 8 | Edge function trust in body | 📢 High | email-send organization_id from request body trusted | Resolve org from authenticated JWT, not client body |
| 9 | Windows CI path hard-coded | 📢 Medium | vitest.config.ts executablePath | Use Playwright-managed browsers; remove Windows path |
| 10 | Rate limiting missing | 📢 Medium | email-send, edge functions | Implement per-user/org rate limiting |

---

## Remediation Priority Order

| Priority | Action | Affected Components | Target Completion |
|----------|--------|--------------------|-------------------|
| **P0 (Immediate)** | Remove `grant all to anon` on 7 business tables | organizations, contacts, deals, sales, tags, tasks | Phase B Complete |
| **P0 (Immediate)** | Replace storage bucket policies with tenant+owner-aware RLS | attachments, whatsapp, generated | Phase B Complete |
| **P0 (Immediate)** | Remove `or public.is_admin()` bypass from RLS policies | All 200+ policies with `is_admin()` in OR clause | Phase B Complete |
| **P1 (High)** | Enable RLS on departments, roles, role_permissions, user_company_memberships | 4 metadata tables | Phase B Complete |
| **P1 (High)** | Restrict view grants (companies_summary, contacts_summary, activity_log) from anon | 3 views | Phase B Complete |
| **P1 (High)** | Fix email-send: don't trust org_id from body, escape template variables, add rate limiting | email-send function | Phase B Complete |
| **P2 (Medium)** | Add tenant_id prefix to storage paths; enforce ownership in policies | All 3 buckets | Phase C Complete |
| **P2 (Medium)** | Fix edge functions: validate inputs, add CORS, add rate limits, fix JWT handling | All edge functions | Phase C Complete |
| **P2 (Medium)** | Fix vitest.config.ts Windows Chromium path for CI compatibility | vitest.config.ts | Phase C Complete |
| **P2 (Medium)** | Add effective date validation to remaining RLS policies | ~20% of policies still missing | Phase C Complete |

---

## Verification Checklist (to be completed after implementation)

### RLS Policy Verification
- [ ] Organization A cannot read Organization B's contacts
- [ ] Organization A cannot read Organization B's deals
- [ ] Organization A cannot modify Organization B's records
- [ ] Organization A cannot delete Organization B's records
- [ ] Employees cannot promote themselves to administrators
- [ ] Users cannot forge another user's identity (user_id tampering)
- [ ] Suspended memberships lose access immediately
- [ ] Expired memberships lose access immediately
- [ ] Authorized group admins access only their permitted organizations
- [ ] Unauthenticated users cannot access business records (anon API blocked)
- [ ] All SELECT policies have `ucm.status = 'active'` check
- [ ] All INSERT policies enforce `tenant_id` matches user's authorized tenant
- [ ] All UPDATE policies prevent moving records to unauthorized organization
- [ ] All DELETE policies check correct role and scope

### Storage Security Verification
- [ ] User A cannot retrieve User B's files from attachments bucket
- [ ] User A cannot overwrite User B's files
- [ ] User A cannot delete User B's files
- [ ] User can only access files in their organization's tenant path (`tenant_id/`)
- [ ] Signed URLs expire after 15 minutes
- [ ] MIME-type validation rejects non-allowed file types
- [ ] File size limits enforced at upload
- [ ] Filenames sanitized (no path traversal possible)

### Edge Function Security Verification
- [ ] JWT verified on every function invocation
- [ ] organization_id resolved from authenticated request, not body
- [ ] Template variables HTML-escaped before substitution
- [ ] Template ownership verified against organization_id
- [ ] Rate limiting active on email function (per user/org)
- [ ] CORS rules explicitly configured per function
- [ ] Safe error responses (no stack traces, no secrets)
- [ ] Audit records added for all mutation operations

### Grant Verification
- [ ] No `grant all to anon` on any business table
- [ ] No `grant all to authenticated` on tables without RLS (departments, roles, etc.)
- [ ] Views granted appropriate permissions (no private data to anon)
- [ ] service_role has all necessary permissions for admin operations
- [ ] user_invitations: revoke all from anon, authenticated; grant all to service_role only

---
*End of RLS_SECURITY_MATRIX.md*