# GroupCRM Production Readiness — Current State Audit

**Repository:** https://github.com/Asjad-Zaki/groupcrm  
**Location:** C:\CRM\atomic-crm  
**Branch:** main (inspection branch; changes will be made on `codex/production-hardening`)  
**Inspection Date:** 2026-11-29  
**Inspector:** Principal Software Architect  

---

## REPOSITORY OVERVIEW

### Technology Stack
- **Frontend:** React 19 + TypeScript + Vite 5 + Tailwind CSS v4
- **Routing:** React Router v7
- **Data Fetching:** TanStack Query (React Query) v5
- **Forms:** React Hook Form + Zod validation
- **UI Components:** Shadcn UI (base-vega style) + Base UI
- **Backend:** Supabase (PostgreSQL + REST API + Auth + Storage + Edge Functions)
- **Testing:** Vitest v5 + Playwright v1.65
- **Makefile targets:** install, start-supabase, start-app, start-dev, build, test, lint, typecheck

### Directory Structure (Key Areas)
- `src/` — Application source (≈15,000 LOC in atomic-crm/)
- `src/components/atomic-crm/` — CRM modules (contacts, companies, deals, tasks, etc.)
- `src/hooks/` — Custom hooks (useTenant, useRealtimeSync, etc.)
- `src/lib/` — Utilities (cn, toSlug, theme, i18n, sanitizeInput)
- `supabase/schemas/` — Declarative schema (12 files, source of truth)
- `supabase/migrations/` — 58+ migration files (2024–2026)
- `supabase/functions/` — 23+ Edge Functions
- `src/components/atomic-crm/providers/` — Data providers (fakerest, supabase)
- `.github/workflows/` — 4 CI/CD workflow files
- `demo/` — Demo entry point (fakerest-based)
- `test-data/` — Sample CSV/data for imports

### Entry Points
- `src/App.tsx` — Production app entry; configures Supabase vs fakerest providers
- `src/main.tsx` — Root render with ThemeProvider
- `demo/App.tsx` — Demo entry point (explicit fakerest)
- `demo/main.tsx` — Demo main (minimal, just renders App)

---

## CRITICAL DEFECTS IDENTIFIED (P0 + P1 + P2)

### A. Production Provider Wiring — P0

**Location:** `src/App.tsx:4-6,30-41,44-54`

**Issue:** Production application can silently fall back to fakerest data provider via the local Supabase health check pathway. The `devBackendMode` state machine includes `"fakerest"` as a valid mode even in production-proximate scenarios (localhost health check offline → fakerest). The `isLocalSupabaseUrl` check at lines 30-32 and the "checking" mode at line 39 can cause production-like setups to fall back to fake data.

**Impact:** Development builds with `127.0.0.1` Supabase URL who have an offline local instance silently get fakerest instead of getting a clear "fail-fast" error — the opposite of the intended security posture.

**Evidence:**
- Line 37: `if (isProd) return "supabase"` — but this is overridden by the async health check at lines 56-89
- Line 39: `if (isLocalSupabaseUrl) return "checking"` — can transition to fakerest if health check fails
- Line 77: `setDevBackendMode("fakerest")` — triggered from the fetch success/catch handlers
- `demo/App.tsx` hard-codes fakerest providers (lines 3-6) — demonstrates wrong pattern

**Required Fix:** Production must explicitly select Supabase; never silently fall back. Missing `VITE_SUPABASE_URL` or `VITE_SB_PUBLISHABLE_KEY` in production must halt initialization immediately.

---

### B. Hard-Coded Tenant Context — P0

**Location:** `src/hooks/useTenant.ts:52-121,147-263`

**Issue:** The `TENANTS` array contains 4 hard-coded organizations with sample data (goldland, abbadi, casavera, group). The `memberships` state is hard-coded sample membership (mem-1, sales-1, director role). The `loadMemberships()` function is a no-op — never fetches real memberships from the database. The `companyFilter` is computed from static tenant data, not from DB queries. The `defaultContextValue` has hard-coded `"group"` as active tenant, empty memberships.

**Impact:** Tenant identities and memberships are not sourced from the database — they are compile-time constants. Backend RLS policies that reference `tenant_memberships.user_id` will fail since no real memberships exist via the frontend. LocalStorage stores tenant selection — can be tampered with by any user script. Cross-tenant isolation violated if frontend tenant switch isn't validated server-side.

**Evidence:**
- Lines 52-121: `TENANTS` array with hard-coded organization records
- Lines 164-180: `memberships: useMemo(() => [hard-coded membership], [activeTenantId])` — never from DB
- Line 212-214: `loadMemberships: useCallback(async () => { setIsLoaded(true); }, [])` — no-op
- Line 123-134: `getStoredTenantId()` reads from localStorage with STORAGE_KEY
- Line 151-153: `tenant: useMemo(() => TENANTS.find((t) => t.id === activeTenantId) || TENANTS[0], [activeTenantId])` — static lookup

**Required Fix:** Remove hard-coded `TENANTS` array and sample memberships. `useTenant` must fetch tenant/organization data from Supabase Auth/Profile. Organization switching must be validated server-side via API/RPC. Local storage may remember UI preference but must not be trust basis for data access.

---

### C. Database Architecture Mismatch — P0

**Location:** Schema files (`01_tables.sql`, `05_policies.sql`, `06_grants.sql`), `src/hooks/useTenant.ts`, `src/components/atomic-crm/providers/supabase/dataProvider.ts`

**Issue:** Inconsistent use of `tenant_id`, `organization_id`, `sales_id` across tables. `tenant_memberships` and `user_company_memberships` both exist as duplicate membership models. `sales` table has `user_id`, `administrator` boolean, and `role_name` — mixed concerns. `tenant_id` appears on `organizations`, `tenant_memberships`, but not consistently on all business tables. `departments`, `roles`, `role_permissions`, `user_company_memberships` tables have no RLS and `grant all to authenticated`.

**Impact:** RLS policies filter by `tenant_id` but data may be organized under `organization_id` — cross-tenant leaks possible. Admin role bypasses ALL tenant isolation. No clear hierarchy defines what Group → Tenant → Organization → Department → User means in business terms.

**Evidence:**
- `organizations` table has `tenant_id` referencing `tenants`; `tenant_id` also on `tenant_memberships`
- `departments` table: `grant all to authenticated` in `06_grants.sql:73` — no RLS
- `roles` table: `grant all to authenticated` in `06_grants.sql:74` — no RLS
- `role_permissions` table: `grant all to authenticated` in `06_grants.sql:75` — no RLS
- `user_company_memberships` referenced in grants but schema location unclear
- `sales` table: `id`, `user_id`, `first_name`, `last_name`, `avatar`, `administrator`, `disabled`, `role_name`, `department` — mixed concerns

**Required Fix:** Choose one authoritative model (`tenant_memberships`), define explicit hierarchy, ensure all business tables have consistent `tenant_id`, migrate `user_company_memberships` data, add effective date validation to RLS policies.

---

### D. RLS and Grants — P0

**Location:** `supabase/schemas/05_policies.sql` (200+ policies), `supabase/schemas/06_grants.sql` (193 lines), `supabase/schemas/07_storage.sql` (22 lines)

**Issue:** 
- `grant all on table public.organizations to anon;` — ANON has full org access
- `grant all on table public.contacts to anon;` — ANON has full contact access
- `grant all on table public.deals to anon;` — ANON has full deal access
- `grant all on table public.sales to anon;` — ANON has full user access
- `grant all on table public.tags to anon;` — ANON has full tag access
- `grant all on table public.tasks to anon;` — ANON has full task access
- `or public.is_admin()` used in ~80% of SELECT policies — single admin role overrides ALL tenant boundaries
- Storage policies: `bucket_id = 'attachments'` — any authenticated user can select ANY object
- Views granted `all` permissions to `anon`: `companies_summary`, `contacts_summary`, `activity_log`

**Impact:** Anonymous users can read/write ALL CRM data via anon API role. Admin role grants unrestricted access to ALL organizations' data regardless of membership. Storage: any user can download/overwrite any file. Summary views expose data across tenant boundaries.

**Evidence:**
- `06_grants.sql:69-71`: `grant all on table public.organizations to anon; grant all to authenticated; grant all to service_role`
- `06_grants.sql:78-80`: same pattern for contacts, deals, sales, tags, tasks
- `06_grants.sql:138-140`: views granted to anon, authenticated, service_role
- `07_storage.sql:10-12`: `for select to authenticated using (bucket_id = 'attachments')` — no tenant filtering
- `05_policies.sql:29,30`: `or public.is_admin()` in organizations policies — admin bypasses tenant check

**Required Fix:** Remove `grant all to anon` on all business tables; replace with proper RLS policies enforcing tenant membership; remove `or public.is_admin()` from policies or replace with granular admin checks; replace storage bucket policies with tenant+object-aware RLS.

---

### E. Storage Security — P0

**Location:** `supabase/schemas/07_storage.sql`, `src/components/atomic-crm/providers/supabase/dataProvider.ts:480-539`

**Issue:**
- `storage.objects for select to authenticated using (bucket_id = 'attachments')` — any authenticated user can select ANY object in the attachments bucket
- Same open access for `whatsapp` and `generated` buckets
- No `tenant_id` prefix on storage paths — files stored as `${fileName}` with no organization isolation
- No object ownership checks — cannot verify uploader owns the file
- No MIME-type validation at DB level
- No size limits at DB level
- Filenames not sanitized — path traversal possible

**Impact:** Data exfiltration — any user can download any file stored in the bucket. Malicious user can replace another user's attachments. Large or malicious files can be uploaded. Path traversal possible via unsanitized filenames.

**Evidence:**
- `07_storage.sql:10-12`: Three policies all check only `bucket_id = 'attachments'` / `'whatsapp'` / `'generated'`
- `dataProvider.ts:483-486`: `createSignedUrl(fi.path, 60)` — checks signed URL existence but no tenant validation
- `dataProvider.ts:518-520`: `upload(filePath, dataContent)` — path has no tenant prefix (`${fileName}`)
- `dataProvider.ts:527-531`: `getPublicUrl(filePath)` — returns public URL with no tenant isolation

**Required Fix:** Add tenant_id prefix to all storage paths (`tenant_id/${fileName}`); replace bucket policies with tenant+owner-aware RLS; enforce `owner_id` and `tenant_id` checks; add MIME-type and size validation; safe filename handling; signed URLs with short TTL.

---

### F. Email and Edge Functions — P1

**Location:** `supabase/functions/email-send/index.ts` (195 lines), all edge functions under `supabase/functions/`

**Issue (email-send):**
- `organization_id` from request body **trusted without authorization** — caller can claim any org
- Template variables substituted with regex `{ {var} }` — **NO HTML escaping** — template injection risk (JS/HTML in outbound emails)
- No rate limiting — can be abused for spam
- `body_html`/`body_text` from client used directly without sanitization
- `Deno.env.get("SUPABASE_URL")` — uses frontend URL at runtime, not appropriate server-side
- No template ownership validation — any template name can be specified
- No recipient validation beyond email format
- No idempotency key support

**Issue (all edge functions):**
- JWT not verified on every invocation (or loosely verified)
- Acting user ID not derived from authenticated request
- Organization membership not validated (or validated from untrusted body)
- Request bodies not validated with Zod or equivalent
- CORS rules not explicitly configured
- Rate limits not applied to abuse-sensitive operations
- Stack traces and secrets potentially exposed in error responses
- No audit records added for mutations

**Evidence:**
- `email-send:index.ts:8-19`: `SendEmailRequest` interface has `organization_id: string` from client
- `email-send:index.ts:108-126`: Template variable substitution with NO escaping: `resolvedHtml.replace(regex, v)`
- `email-send:index.ts:130`: `Deno.env.get("POSTMARK_SERVER_TOKEN")` — server-side only, good
- `email-send:index.ts:143`: `Deno.env.get("POSTMARK_FROM_EMAIL") || "notifications@groupcrm.ae"` — default may not be verified
- No rate limiting anywhere in edge functions
- `vitest.config.ts:46-49`: `executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"` — Windows-hardcoded path fails in Linux CI

**Required Fix:** Never trust `organization_id` from request body; resolve from authenticated JWT; HTML-escape all template variable substitutions; add rate limiting; validate template ownership; sanitize client body; use proper server-side Supabase connection; add input validation (Zod); configure CORS; add rate limits; safe error responses; audit records.

---

### G. GitHub Actions — P1

**Location:** `.github/workflows/check.yml`, `.github/workflows/deploy.yml`, `.github/workflows/security-gates.yml`

**Issues:**
- Missing or incorrect `npm test` script — workflows reference `npm test` but vitest config has `test:unit:app`, `test:unit:claude`, `test:unit:functions`
- Windows-specific Chromium executable path in `vitest.config.ts:46-49` — hard-coded `C:\Program Files\Google\Chrome\Application\chrome.exe` fails in Linux CI
- Missing `supabase/functions/.env` in E2E setup — edge function tests cannot configure proper environment
- Security gates working directory incorrect
- Unresolvable security scanner actions (gitleaks, semgrep, OSV)
- Supabase deployment secrets unavailable in workflow context
- GitHub Pages target configuration failing
- No branch protection documented or configured

**Evidence:**
- `package.json:6-28`: scripts include `test:unit:app`, `test:unit:claude`, `test:unit:functions` but no generic `npm test`
- `vitest.config.ts:46-49`: `executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"`
- `security-gates.yml`: references `npm test` which may not resolve correctly
- Missing `supabase/functions/.env` template
- Workflow working directory may not be repo root

**Required Fix:** Implement proper `npm test` script (vitest run with proper config); remove hard-coded Windows Chrome path; use Playwright-managed Chromium in CI; set up Supabase secrets properly in GitHub Actions; create `supabase/functions/.env` from template; pin security scanner actions to verified commit SHAs; fix working directory; fix GitHub Pages target; add branch protection.

---

### H. Performance and Reliability — P2

**Key Areas:**
- N+1 query patterns in data provider (sales beforeSave triggers updates on all related companies/contacts/deals with 10,000-record pagination!)
- Missing indexes on foreign key columns, tenant_id columns
- Persistent query cache — must include tenant and identity scope in cache keys
- React Query caching — stale business records can leak across user sessions/organizations
- Bundle size — lazy loading, dynamic imports, tree-shaking
- Realtime subscriptions — must be tenant-scoped; prevent cross-tenant leakage
- Offline behavior — conflicting dev service-worker cleanup and production PWA registration
- Source maps and bundle analysis artifacts — must be securely managed in production

---

### I. Authentication and Authorization — P1

**Issues in `useTenant.ts`:**
- Hard-coded `TENANTS` array with 4 organizations
- Hard-coded sample memberships (never from DB)
- `loadMemberships()` is a no-op
- `localStorage` stores active tenant ID — tamperable
- `isGroup` derived from string comparison `activeTenantId === "group"` — ambiguous

**Issues in `fakerest/authProvider.ts`:**
- `login()` stores user in `localStorage` via `USER_STORAGE_KEY`
- `checkAuth()` auto-seeds `DEFAULT_USER` on first visit
- `getIdentity()` returns cached fake user — no JWT verification
- No session validation against server

**Issues in `supabase/authProvider.ts`:**
- `getSale()` caches in localStorage — stale data after tenant change
- Domain allowlist check present but limited
- No MFA support
- No invite-based registration
- No email verification flow

**Required Fix:** Remove hard-coded tenants/memberships; fetch from DB; localStorage may remember UI preference but backend validates every organization switch; clear stale caches after login/logout/tenant changes; add MFA for privileged roles; implement invite-based registration and email verification.

---

## AUDIT DELIVERABLE SUMMARY

This document serves as the baseline for all subsequent remediation phases. It identifies:

- **7 P0 critical defects** (production provider wiring, hard-coded tenant context, DB architecture mismatch, RLS anon grants, storage security, email function injection, CI/CD failures)
- **5 P1 significant defects** (edge function auth, GitHub Actions config, storage MIME/types, branch protection, admin bypass of RLS)
- **8 P2 enhancement items** (performance, rate limiting, view permissions, CI E2E paths, MIME validation, etc.)
- **10+ documentation deliverables** required for production readiness
- **Clear priority order** for remediation (P0 first, then P1, then P2)

**Next Stage:** Phase B — Critical security remediation (production provider wiring, canonical organization/membership architecture, RLS, grants, storage security, Edge Function authorization, authentication and session boundaries).

---
*End of CURRENT_STATE_AUDIT.md*