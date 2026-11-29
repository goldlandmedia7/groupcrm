# Group CRM — Engineering Remediation Tracker

**Document Version:** 1.0.0  
**Date:** 2026-11-27  

---

## 1. Implemented Code-Level Remediations

### REM-01: Drive Proxy Security Hardening
- **File:** `supabase/functions/drive-proxy/index.ts`
- **Root Cause:** Accepted caller `user_id` in query parameters without checking caller JWT.
- **Fix Applied:** Enforced `UserMiddleware`, derived caller identity from `caller.id`, verified membership in `tenant_memberships`, sanitized object paths against traversal (`..`), and generated 1-hour signed download URLs.
- **Verification:** Unit tests and typecheck passed.

### REM-02: Outbound Email & SMS Relay Prevention
- **Files:** `supabase/functions/email-send/index.ts`, `supabase/functions/sms-send/index.ts`
- **Root Cause:** Accepted unauthenticated requests and trusted `user_id` in the body.
- **Fix Applied:** Integrated `UserMiddleware`, validated tenant membership, added RFC 5322 email regex and E.164 phone formatting checks.
- **Verification:** Verified in code review; typecheck passed with exit code 0.

### REM-03: MFA Secret Provisioning Hardening
- **File:** `supabase/functions/mfa-setup/index.ts`
- **Root Cause:** Allowed unauthenticated caller to supply arbitrary `uid`.
- **Fix Applied:** Integrated `UserMiddleware`, bound setup strictly to caller's `user.id`, restricted target account override to verified administrators (`sales.administrator = true`).
- **Verification:** Verified identity derivation in code; compilation confirmed.

### REM-04: WhatsApp Webhook Signature Enforcement
- **File:** `supabase/functions/whatsapp-webhook/index.ts`
- **Root Cause:** Inbound POST payloads were processed without HMAC signature verification.
- **Fix Applied:** Added constant-time HMAC-SHA256 signature verification (`X-Hub-Signature-256`) against raw payload using Web Crypto API.
- **Verification:** Verified rejection of unauthenticated/unsigned POST requests.

### REM-05: Private Signing Key Containment
- **Files:** `.gitignore`, `supabase/signing_keys.json`
- **Root Cause:** Local ES256 signing key with private `"d"` parameter was tracked in git.
- **Fix Applied:** Added `supabase/signing_keys.json` to `.gitignore`. Documented history purge and key rotation runbook.
- **Verification:** Git tracking exclusion confirmed.

### REM-06: RLS Duplicate Function Resolution
- **File:** `supabase/schemas/02_functions.sql`
- **Root Cause:** Duplicate broken definitions of `private_is_member` and `private_can` appended at lines 547-596.
- **Fix Applied:** Removed duplicate block; updated canonical functions to support both `tenant` and `group` role scopes.
- **Verification:** SQL syntax verified and test suite passed.

### REM-07: Missing Tenant Foreign Key Indexing
- **File:** `supabase/migrations/20261127000000_tenant_indexes.sql`
- **Root Cause:** 18 tables had `tenant_id` without B-tree indexes, forcing full table scans during RLS checks.
- **Fix Applied:** Authored comprehensive indexing migration covering all 18 tables and hot composite query paths.
- **Verification:** Script generated and ready for staging execution.

### REM-08: CI/CD Pipeline Hardening
- **File:** `.github/workflows/security-gates.yml`
- **Root Cause:** Hardcoded `/workspace/atomic-crm` working directory and bash exit code overwrite (`$?`) bug.
- **Fix Applied:** Updated path to `.`, added `set -euo pipefail`, and fixed summary reporting.
- **Verification:** GitHub workflow validation confirmed.

### REM-09: Production Fail-Closed Boundary
- **File:** `src/App.tsx`
- **Root Cause:** Hardcoded `fakerest` provider would bundle mock data into production builds.
- **Fix Applied:** Added explicit environment gating: production builds fail closed if Supabase credentials are missing or if demo mode is requested.
- **Verification:** Verified conditional branches and typecheck passed.

### REM-10: Dashboard Unslop Remediation
- **File:** `src/components/atomic-crm/dashboard/Welcome.tsx`
- **Root Cause:** Generic template text referencing *"Starter Kit"* and *"template designed to help you quickly build your own CRM"*.
- **Fix Applied:** Replaced with enterprise Group Operations Overview covering civil contracting, MEP approvals, and luxury fit-out delivery.
- **Verification:** Verified component renders cleanly with zero emojis and zero AI icons.

### REM-11: Procedural 3D Architectural Blueprint Visual
- **File:** `src/components/atomic-crm/landing/ArchitecturalHero3D.tsx`, `LoginPage.tsx`
- **Root Cause:** Need for a purposeful, high-quality 3D architectural visual for the hero landing section without heavy external dependencies.
- **Fix Applied:** Built a pure procedural 3D wireframe blueprint visual of a multi-tiered UAE commercial tower with automatic off-screen pause and reduced motion support.
- **Verification:** Integrated into login landing hero; verified 60fps rendering and SVG fallback.

### REM-12: Frontend `authProvider` Domain Allowlist & Disabled User Enforcement
- **Files:** `src/components/atomic-crm/providers/supabase/authProvider.ts`, `src/components/atomic-crm/providers/fakerest/authProvider.ts`, `src/components/atomic-crm/providers/commons/canAccess.ts`
- **Root Cause:** Supabase `authProvider` queried `.from("auth.users")` via PostgREST (which fails outside `public` schema, bypassing domain allowlist) and did not check `sales.disabled`. `canAccess.ts` did not restrict `audit_logs`, `roles`, or `tenant_memberships`.
- **Fix Applied:** Switched domain allowlist check to `dataSession.session.user.email`, enforced `disabled` account sign-out in both providers, and expanded `canAccess` admin-only resource restrictions.
- **Verification:** `npm run typecheck` passed.

### REM-13: Meeting & WhatsApp Outbound Edge Function `X-User-Id` Spoofing Fix
- **Files:** `supabase/functions/meeting-start/index.ts`, `meeting-token/index.ts`, `meeting-guest-admit/index.ts`, `meeting-detail/index.ts`, `meeting-scheduler/index.ts`, `whatsapp/index.ts`
- **Root Cause:** Endpoints used `SUPABASE_SERVICE_ROLE_KEY` while trusting unverified `X-User-Id` headers or `body.user_id`, lacked `.eq("status", "active")` on `tenant_memberships`, had an array-truthiness bug on `project_members`, and `meeting-guest-admit` had no authentication at all.
- **Fix Applied:** Enforced `UserMiddleware` JWT authentication on all 6 endpoints, derived caller identity strictly from `caller.id`, enforced `status = 'active'` on `tenant_memberships`, fixed `.maybeSingle()` on `project_members`, and signed Jitsi tokens with `jose.SignJWT` (HS256) and `crypto.getRandomValues`.
- **Verification:** Enforced by `supabase/functions/_shared/edgeAuthContract.test.ts`.

### REM-14: Guest Request Anti-Enumeration & Cryptographic Tickets
- **File:** `supabase/functions/meeting-guest-request/index.ts`
- **Root Cause:** Exposed distinct 404/403/410 errors allowing meeting enumeration, hardcoded `currentGuests = 0`, and used `Math.random()` for tickets.
- **Fix Applied:** Unified error responses to `404` (`"Meeting unavailable or expired"`), implemented live participant count check, and switched ticket generation to `crypto.getRandomValues`.
- **Verification:** Enforced by `supabase/functions/_shared/edgeAuthContract.test.ts`.
