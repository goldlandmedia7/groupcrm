# GroupCRM Complete Testing Strategy

**Purpose:** Automated regression suite covering the actual product — functional, security, and integration testing.

**Generated:** 2026-11-29  
**Test Framework:** Vitest v5 (app, claude, projects) + Playwright v1.65 (E2E) + pgTAP (RLS integration tests)  

---

## Table of Contents

1. [Functional Testing](#functional-testing)
2. [Security Testing](#security-testing)
3. [Regression Requirements](#regression-requirements)
4. [Test Infrastructure](#test-infrastructure)
5. [Test Data Management](#test-data-management)
6. [Running the Test Suite](#running-the-test-suite)

---

## 1. Functional Testing

### 1.1 Login and Logout

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-001 | Supabase login with valid email/password | User redirected to home; Supabase session established; `useTenant` loads user's organizations |
| FT-002 | Supabase login with SSO | SSO flow initiated; user redirected to identity provider; callback completes successfully |
| FT-003 | Logout | Supabase session cleared; all frontend caches cleared; user redirected to login page |
| FT-004 | Session revocation (admin-initiated) | User's session invalidated; forced logout; toast notification "Your session has been revoked" |
| FT-005 | Login with invalid credentials | Error message "Invalid email or password"; login form remains active; no session created |

**Code Structure (vitest, app project):**
```ts
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import { supabase } from "@/lib/supabase";
import App from "@/App.tsx";

describe("FT-001: Supabase login", () => {
    it("logs in with valid credentials and establishes session", async () => {
        const { data: { session } } = await supabase.auth.signInWithPassword({
            email: "test@example.com",
            password: "Password123!",
        });
        expect(session).not.toBeNull();
        // Check that useTenant loads organizations
        const wrapper = mount(App);
        await wrapper.vm.$nextTick();
        // Verify tenant context populated from DB
    });
});
```

### 1.2 User Invitations

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-006 | Invite user to organization | Invitation sent; email received; invitation appears in database |
| FT-007 | Accept invitation | New user signs up; automatically added to organization; role assigned |
| FT-008 | Resend invitation | Original invitation invalidated; new invitation sent; email resent |
| FT-009 | Revoke invitation | Invitation cancelled; no email sent; database updated; admin notified |

**FT-010:** Verify invitation email contains correct token and organization context.

### 1.3 Membership Switching

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-011 | Switch between accessible organizations | UI organization selector updates; RLS policies auto-apply for new tenant; data changes reflect new organization's data |
| FT-012 | Denied organization switch (suspended user) | Switch blocked; toast "You are suspended from this organization"; no data change |
| FT-013 | Remember selected org as UI preference | localStorage preference persisted; selected org persisted across sessions (optional) |

**FT-014:** Verify that organization switch triggers `tenantChanged` CustomEvent.

### 1.4 Role Management

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-015 | Promote user to Organization Admin | User's role updated; UI reflects new permissions; organization-scoped admin check passes |
| FT-016 | Demote user from admin | Role reverted; permissions revoked; UI updated |
| FT-017 | Standard user cannot promote themselves | Attempted promotion silently fails or shows error; RLS prevents elevation |
| FT-018 | Role configuration via admin UI | New role created in `role_permissions` table; UI reflects new permission; immediate effect on data access |

**FT-019:** Verify that role changes take effect immediately without page reload (React Query refetch).

### 1.5 Lead Management

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-020 | Create lead | Lead created with valid data; assigned to current user's organization; `nb_leads` counter updated on company |
| FT-021 | Convert lead to contact/deal | Lead converted; new contact/deal created; lead marked as converted; activity log entry |
| FT-022 | Lead source tracking | Lead source stored; visible in lead details; searchable by source |
| FT-023 | Lead stage transitions | Stage can be moved forward; backward transitions blocked or require approval; stage history logged |

**FT-024:** Verify that lead conversion updates `contacts.nb_contacts` and `deals.nb_deals` counters.

### 1.6 Contact Management

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-025 | Create contact | Contact created; associated with current user's organization; avatar upload works; `company.nb_contacts` incremented |
| FT-026 | Edit contact | Contact updated; changes reflected in UI and database; audit log entry created |
| FT-027 | Delete contact (admin only) | Contact deleted; `company.nb_contacts` decremented; activity log entry; permission check enforces admin only |
| FT-028 | Contact cross-tenant access denial | User from Org A cannot view Org B's contacts; RLS policy denies access |

**FT-029:** Verify that contact avatar upload generates signed URL with 15-min TTL.

### 1.7 Deal Lifecycle

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-030 | Create deal | Deal created in Kanban pipeline; associated with current organization; stage = "initial"; `company.nb_deals` incremented |
| FT-031 | Move deal between stages | Deal moved to next stage; `stage.history` logged; index recalculated if archived |
| FT-032 | Archive/unarchive deal | Deal archived; index reset to 0; can be unarchived; activity log entry |
| FT-033 | Deal cross-tenant access denial | User from Org A cannot view/or modify Org B's deals; RLS blocks access |

**FT-034:** Verify that deal archival updates `deal.index` and related company counters.

### 1.8 Quotation/Invoice Workflows

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-035 | Generate quotation from deal | Quotation created with deal data; template selected; variable substitution working (with HTML escaping) |
| FT-036 | Create invoice from quotation | Invoice generated; VAT calculated; payment terms added; linked to quotation |
| FT-037 | VAT calculation | VAT rate applied correctly based on organization's currency/location; visible in invoice total |
| FT-038 | Payment tracking | Payment marked as received; invoice status updated; activity log entry; payment date recorded |

**FT-039:** Verify that quotation template variables are HTML-escaped (no JS/HTML injection in delivered email).

### 1.9 Project Management

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-040 | Create project from deal | Project created with deal data; linked to source deal; project milestones table populated |
| FT-041 | Add milestones to project | Milestone created with target date; status tracked; progress percentage calculated |
| FT-042 | Site visit daily log | Daily site log created; associated with project; site visit date/time recorded; photo upload optional |
| FT-043 | Project approvals | Approval workflow active; required approvers selected; approval status tracked; notification sent on approval |

**FT-044:** Verify that project creation respects user's organization membership (RLS enforces tenant_id).

### 1.10 Tasks and Approvals

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-045 | Create task | Task created with valid data; assigned to user or team; due date set; notification sent |
| FT-046 | Mark task done/undone | Task status toggled; `contact.nb_tasks` incremented/decremented; activity log entry; email notification if assignee changed |
| FT-047 | Task recurrence | Recurring task created with specified frequency; each occurrence has unique ID; parent task tracked |
| FT-048 | Approval workflow | Task/quote/invoice requires specified approver(s); approval tracked; notification on decision; status updated |

**FT-049:** Verify that task completion updates contact's `nb_tasks` counter correctly (increment on undone, decrement on done).

### 1.11 File Uploads

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-050 | Attachment upload to notes | File uploaded to `tenant_id/` path in attachments bucket; MIME-type validated; size limit enforced (e.g., max 10MB); preview generated |
| FT-051 | File size limit exceeded | Upload rejected; error "File too large (max 10MB)"; no file stored in bucket |
| FT-052 | Invalid MIME-type rejection | Upload rejected for .exe, .scr, or other disallowed types; error "Invalid file type" |
| FT-053 | Cross-tenant file access denial | User from Org A cannot download Org B's attachments; RLS policy denies access; signed URL returns 403 |

**FT-054:** Verify that uploaded files are virus-scanned (or integration with ClamAV/api marked as TODO).

### 1.12 Email and WhatsApp

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-055 | Email sending (authorized users only) | Email sent via Postmark; template variables substituted (HTML-escaped); delivery confirmed via Postmark API; activity log entry |
| FT-056 | Template variable substitution | `{{variable}}` replaced with value; HTML-escaped (no JS injection); delivered email contains safe HTML |
| FT-057 | Template ownership validation | User can only select templates belonging to their organization; attempt to use another org's template rejected |
| FT-058 | WhatsApp message sending | WhatsApp message sent via Twilio; template used; delivery confirmed; activity log entry |

**FT-056 (duplicate for emphasis):** Verify that `{{customer_name}}` substitution produces `John Doe` not `<script>alert(1)</script>` in delivered email.

### 1.13 Search

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-057 | Global search across resources | Search box queries across contacts, deals, companies, tasks; results tenant-scoped (only org user belongs to) |
| FT-058 | Tenant-scoped search results | User from Org A searches; only Org A's records appear; Org B's records hidden by RLS |
| FT-059 | Fuzzy matching | Partial name/email matches returned; ranked by relevance; no case-sensitivity |

**FT-060:** Verify that search query uses proper FTS operators (`email_fts@ilike`, `phone_fts@ilike`, `${column}@ilike`).

### 1.14 Mobile Layouts

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| FT-061 | Responsive design breakpoints | UI adapts at mobile (375px), tablet (768px), desktop (1280px) breakpoints; navigation menu transforms to hamburger; touch-friendly interactions |
| FT-062 | Mobile navigation | Hamburger menu opens/closes; drawer slides in from left; quick links accessible |
| FT-063 | Touch-friendly interactions | Buttons and touch targets minimum 44px high; swipe gestures supported where applicable; no small tap targets |

**FT-064:** Verify that dashboard widgets stack vertically on mobile; horizontal scrolling avoided on critical sections.

---

## 2. Security Testing

### 2.1 Unauthenticated API Access

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-001 | Anonymous users cannot read business tables | API calls to `/rest/contacts`, `/rest/deals`, etc. with anon key return 403 or RLS-denied results |
| ST-002 | Anonymous users cannot write business tables | CREATE operations with anon key rejected; no data inserted |
| ST-003 | Anonymous users cannot execute privileged RPCs | Calls to `rpc:handle_new_user`, `rpc:merge_contacts` without proper auth rejected |
| ST-004 | Anonymous users cannot access storage objects | Signed URL generation or direct access blocked for anon role |

**ST-005:** Verify that `anon` role can only access `favicons_excluded_domains` and public summary views.

### 2.2 Cross-Tenant Access

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-006 | Org A cannot read Org B's contacts | User authenticated as Org A member queries `contacts`; zero Org B records returned; RLS enforces `tenant_id` |
| ST-007 | Org A cannot modify Org B's deals | Update operation on Org B's deals fails with RLS policy check error |
| ST-008 | Org A cannot delete Org B's notes | Delete operation on Org B's contact notes fails; RLS `DELETE` policy denies |
| ST-009 | Org A cannot access Org B's projects | Project queries restricted to Org A's `tenant_id` only |
| ST-010 | Org A cannot use Org B's email templates | Template selection disabled or returns only Org A's templates |

**ST-011:** Comprehensive cross-tenant test: create user in Org A, log in as Org A, attempt all data operations against Org B data — all must be denied.

### 2.3 Insecure Direct Object References

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-012 | User cannot access another user's sales record | Changing `user_id` in API request URL/query params yields own records only; RLS based on JWT `user_id` |
| ST-013 | User cannot access another tenant's files via storage path | Guessing `tenant_id/filename` path returns 403 or different user's file not found |
| ST-014 | User cannot forge another organization's ID in API requests | Organization ID from request body/query params validated against user's actual membership |

**ST-015:** Test parameter tampering: modify `sales_id`, `contact_id`, `deal_id` in API requests — all must be rejected if not user's own.

### 2.3 Role Escalation

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-016 | Standard user cannot promote themselves to admin | Attempted role change via API rejected; RLS check fails; error "Insufficient permissions" |
| ST-017 | User cannot change their own role_id in membership | UPDATE on `tenant_memberships` with new `role_id` rejected if not admin |
| ST-018 | User cannot assign admin role to another user | Only Organization Admins (verified via `is_admin_scope('organization')`) can assign admin roles |

**ST-019:** Test role escalation via direct database update — must be prevented by RLS and application-level checks.

### 2.4 Forged User IDs

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-020 | JWT identity must match authenticated session | Modifying `user_id` claim in JWT (if possible) results in session invalidation; app uses `auth.uid()` from Supabase client |
| ST-021 | Cannot impersonate another user via API | API requests with another user's ID in body/query rejected by RLS; only own data accessible |

**ST-022:** Test that Supabase auth state changes (login/logout) clear all cached user data; stale data not reused.

### 2.5 Storage Access Violations

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-023 | User A cannot retrieve User B's files | Direct storage path access or signed URL for Org B's files returns 403 for Org A user |
| ST-024 | User A cannot overwrite User B's files | Upload attempt with Org B's path/name rejected; own files overwrite permitted |
| ST-025 | User A cannot delete User B's files | Delete operation on Org B's attachments rejected by RLS; own files deletable |

**ST-026:** Test that storage paths include `tenant_id/` prefix; cross-tenant access impossible without valid membership.

### 2.6 Unauthorized Mutations

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-027 | Creating records with another org's ID rejected | CREATE operation with `tenant_id` belonging to another organization rejected by RLS INSERT check |
| ST-028 | Updating records to move to unauthorized org rejected | UPDATE operation that changes `tenant_id` to user's unauthorized org rejected by RLS WITH check |
| ST-029 | Deleting records without proper role rejected | DELETE without `is_admin_scope()` or active membership rejected; error "Insufficient permissions" |

**ST-030:** Test that `beforeUpdate`/`beforeCreate` hooks in data provider also enforce organization boundaries (not just RLS).

### 2.7 Public Webhook Abuse

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-031 | Webhook endpoints reject requests without proper auth | `email-send`, `whatsapp-webhook`, `postmark` endpoints require valid signature/verification token |
| ST-032 | Signature verification works for known providers | Postmark webhook signature validated; Twilio webhook signature validated; rejected if invalid |
| ST-033 | Rate limiting prevents webhook abuse | After threshold (e.g., 10 requests/min), subsequent webhook requests rate-limited; 429 response |

**ST-034:** Test webhook replay attack — same signature repeated rapidly should be rate-limited after threshold.

### 2.8 SQL Injection

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-035 | RPC calls with user input are parameterized | `rpc:global_search` with user query uses parameterized query; no string concatenation in SQL generation |
| ST-036 | No string concatenation in dynamic SQL | All SQL generated via Supabase JS client or pgsql-ast-parser; no raw `SELECT * FROM ${table}` patterns |

**ST-037:** Test SQL injection via global search query field — special characters (`'`, `;`, `--`) handled safely; no database errors.

### 2.9 Email Template Injection

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-038 | Template variable substitution HTML-escapes values | `{{customer_name}}` with value `<script>alert(1)</script>` produces literal text, not executed JS in delivered email |
| ST-039 | No arbitrary HTML injection via `{{variable}}` | Variable substitution from user input does not break out of HTML context |
| ST-040 | Variable names from approved list only | Only pre-approved variable names (e.g., `customer_name`, `deal_name`) accepted; custom variables rejected |

**ST-041:** Test email template with `{{name}}` = `"; DROP TABLE users; --` — must not cause SQL injection; must produce literal text.

### 2.10 Rate Limiting

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-042 | Email function has per-user/org rate limit | After 5 emails per hour per user, subsequent sends rate-limited; 429 "Too Many Requests" |
| ST-043 | API endpoints have reasonable limits | Global API rate limit (e.g., 100 requests/min); 429 after threshold |
| ST-044 | Abuse-sensitive operations blocked after threshold | Deal creation, contact creation, email sending all have independent rate limits |

**ST-045:** Test that email function rate limit is per-organization (not global); Org A's limit doesn't affect Org B.

### 2.11 Session Revocation

| Test Case | Description | Expected Result |
|-----------|-------------|-----------------|
| ST-046 | Logout invalidates Supabase session | After logout, `supabase.auth.getSession()` returns null; frontend caches cleared; redirect to login |
| ST-047 | Token refresh follows expected flow | Access token refreshed automatically; no 401 loops; refresh token valid for 30 days |
| ST-048 | Concurrent session limit respected | Max 3 simultaneous sessions per user; 4th session rejected or oldest auto-terminated |

**ST-047:** Test that login from new browser while existing session active creates new session; previous session may be terminated based on policy.

---

## 3. Regression Requirements

### 3.1 Existing Workflow Preservation

| Requirement | Description | Test Reference |
|-------------|-------------|----------------|
| RW-001 | Existing supported workflows must continue to work | All FT-001 through FT-064 must pass after remediation changes |
| RW-002 | Every identified defect should receive a regression test | Each of the 49+ test cases above maps to a specific previously-identified defect |
| RW-003 | Fix the root cause rather than making tests permissive | Security tests should fail if RLS/grants/storage are broken — not relaxed to pass |
| RW-003 | Avoid skipped tests without documented justification | All tests run; no `it.skip` or `test.skip` without comment explaining why |
| RW-004 | Preserve deterministic test data | Test data generated from known fixtures; seed data consistent across test runs |
| RW-005 | Use isolated test databases | RLS tests use separate test identities/orgs; data does not leak between test cases |

### 3.2 Root Cause Fixes

| Defect | Root Cause Fix | Regression Test |
|--------|---------------|-----------------|
| P0: Hard-coded tenant context | Fetch tenants from Supabase profile/DB, not compile-time constants | FT-011: org switch works with real DB data |
| P0: RLS anon grants | Remove `grant all to anon`; enforce tenant membership in RLS policies | ST-001: anon cannot read business data |
| P0: Storage open access | Tenant+object-aware RLS; signed URLs; ownership checks | ST-023: User A cannot get User B's files |
| P1: Email injection | HTML-escape template variables; validate template ownership | ST-038: `{{script}}` produces literal text |
| P1: Edge function trust | JWT verified; org from auth body not trusted; Zod input validation | ST-027: CREATE with wrong org_id rejected |

### 3.3 Test Data Management

- **Seed data:** CSV imports (`test-data/contacts.csv`, `test-data/companies_sample.csv`, `test-data/deals_sample.csv`) used for initial test data
- **Isolated databases:** RLS integration tests use separate test organizations; no cross-test data leakage
- **Test IDs:** Deterministic test IDs generated from fixture data; not random (ensures reproducibility)
- **Cleanup:** After each test, data belonging to test tenants/orgs cleaned up; persistent data only from seed imports

### 3.4 Test Execution Order

1. **Unit tests** (`vitest run --project app`, `--project functions`, `--project claude`) — run on every PR
2. **RLS integration tests** — use pgTAP; test cross-tenant isolation with 2+ organizations
3. **E2E tests** (`playwright test`) — full user workflows; run on CI on every push to main
4. **Security tests** — standalone test suite; run after unit + E2E; verify security gates

---

## 4. Test Infrastructure

### 4.1 Vitest Configuration

Three projects defined in `vitest.config.ts`:

| Project | Purpose | Browser | Notes |
|---------|---------|---------|-------|
| `app` | React/DOM unit tests, real browser (Playwright/Chromium) | Chromium (headless in CI, headed locally) | Has Windows Chrome path HARD-CODED at line 46-49 — MUST REMOVE for CI compatibility |
| `claude` | Agent-harness hook tests, Node-only | No DOM | Spawns `.claude/hooks/*.mjs` subprocesses |
| `functions` | Supabase Edge Function tests, Deno imports | Node only | Aliases: `jsr:@supabase/supabase-js@2` → `npm:@supabase/supabase-js` |

**Required Fix:** Remove `executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"` from vitest.config.ts; let Playwright manage browsers.

### 4.2 E2E Testing (Playwright)

- **Configuration:** `playwright.config.ts` — Chromium (desktop + headless-shell in CI), Mobile Chrome (Pixel 5)
- **Base URL:** `PLAYWRIGHT_BASE_URL` env var (staging/prod URLs)
- **Environment files:** `.env.e2e` — loaded but must NOT contain real secrets
- **Tests:** `e2e/` directory — `*.spec.{ts,tsx}`

**E2E Test Areas:**
- Login/logout flow
- Organization selection and switching
- Contact/deal creation and management
- File uploads and downloads
- Email sending (authorized only)
- Mobile responsive behavior

### 4.3 RLS Integration Tests (pgTAP)

- **Location:** `supabase/tests/` or dedicated test SQL files
- **Test identities:** Two+ different organization members (Org A, Org B)
- **Tests:**
  - Org A cannot read Org B records
  - Org A cannot modify Org B records
  - Org A cannot delete Org B records
  - Suspended memberships lose access
  - Expired memberships lose access
  - Employees cannot promote themselves to admins
  - Users cannot forge another user's identity
  - Unauthenticated users cannot access business records

**Execution:** `npx supabase db exec --test` or via `psql` with test database.

### 4.4 Test Reports and Artifacts

- **Vitest:** JUnit XML reports (`vitest --reporter=junit`)
- **Playwright:** HTML report (`playwright test`, `playwright show-report`)
- **ESLint:** JSON output for CI integration
- **Security scans:** SARIF format for GitHub Code Scanning

**CI Integration:** All test artifacts uploaded as workflow artifacts; failing checks set `exit-code: 1`.

---

## 5. Test Data Management

### 5.1 Seed Data CSV Files

| File | Contents | Usage |
|------|----------|-------|
| `test-data/contacts.csv` | Contact records (first_name, last_name, email, company_id, etc.) | Initial test data; `npm run import:test-data` or manual Supabase REST import |
| `test-data/companies_sample.csv` | Company/organization records | Populates `organizations` and `tenants` tables |
| `test-data/deals_sample.csv` | Deal records | Populates `deals` pipeline |
| `test-data/invitations.csv` | User invitation records | Pre-seeded invitations for invitation flow tests |

**Seed Command:** `node ./scripts/seed-test-data.mjs` (or similar script in `scripts/`)

### 5.2 Test Tenant Organization Setup

For RLS integration tests, create exactly 2+ test organizations:

```sql
-- Example: Create 2 test organizations
INSERT INTO public.tenants (id, name, legal_name, domain, tenant_id, branding, settings, active)
VALUES 
  ('test-org-a', 'Test Org A', 'Test Org A Ltd', 'test-orga.example', 'org_a', 
   JSONB_BUILD_OBJECT('logo', 'ORG-A', 'primary', '#3B82F6', 'accent', '#1D4ED8'),
   JSONB_BUILD_OBJECT('currency', 'USD', 'timezone', 'UTC'), true),
  ('test-org-b', 'Test Org B', 'Test Org B Ltd', 'test-orgb.example', 'org_b', 
   JSONB_BUILD_OBJECT('logo', 'ORG-B', 'primary', '#EF4444', 'accent', '#F87171'),
   JSONB_BUILD_OBJECT('currency', 'USD', 'timezone', 'UTC'), true);

-- Create corresponding organizations
INSERT INTO public.organizations (id, name, legal_name, tenant_id, active)
VALUES 
  ('test-org-a', 'Test Org A', 'Test Org A Ltd', 'test-org-a', true),
  ('test-org-b', 'Test Org B', 'Test Org B Ltd', 'test-org-b', true);
```

### 5.3 Test User Creation

For each test organization, create a test user in `sales` table:

```sql
INSERT INTO public.sales (id, user_id, first_name, last_name, email, administrator, disabled, role_name, department)
VALUES 
  ('user-org-a', 'auth0|test-user-a', 'Alice', 'Anderson', 'alice@test-orga.example', false, false, 'Sales Manager', 'Sales'),
  ('user-org-b', 'auth0|test-user-b', 'Bob', 'Benson', 'bob@test-orgb.example', false, false, 'Sales Manager', 'Sales');
```

Then create memberships:

```sql
INSERT INTO public.tenant_memberships (id, sales_id, tenant_id, role_id, department, job_title, status, is_temporary, effective_from, effective_to)
VALUES 
  ('mem-org-a', 'user-org-a', 'test-org-a', 'role-manager', 'Sales', 'Sales Manager', 'active', false, '2026-01-01', null),
  ('mem-org-b', 'user-org-b', 'test-org-b', 'role-manager', 'Sales', 'Sales Manager', 'active', false, '2026-01-01', null);
```

### 5.4 Test Data Cleanup

- After each E2E/test suite run, clean up test-specific data
- Keep seed data (CSV imports) intact for reproducibility
- Use database transactions that roll back after test suite
- Never commit test data or real user data to version control

---

## 6. Running the Test Suite

### 6.1 Unit Tests (Vitest)

```bash
# Run all unit test projects
npm run test:unit:app     # React/DOM tests (app project)
npm run test:unit:claude  # Agent harness hook tests (claude project)
npm run test:unit:functions  # Edge function tests (functions project)

# Run single project with custom reporter
npm run test:unit:app -- --reporter=verbose
npm run test:unit:app -- --reporter=junit  # for CI artifact generation
```

### 6.2 Edge Function Tests

```bash
# Run function tests
npm run test:unit:functions

# Run with verbose output and coverage
npm run test:unit:functions -- --reporter=verbose --coverage
```

### 6.3 E2E Tests (Playwright)

```bash
# Install Playwright browsers if not already
npx playwright install

# Run E2E tests
npm run test:e2e

# Run headed (visible browser) for debugging
npm run test:e2e -- --headed

# Run specific test file
npm run test:e2e -- contact-spec.ts
```

### 6.4 RLS Integration Tests

```bash
# Run via Supabase CLI against test database
psql "postgresql://postgres:PASSWORD@localhost:54322/postgres" -f supabase/tests/rls_security_tests.sql

# Or via Supabase dashboard SQL editor
-- Connect to project's postgres instance
-- Run test SQL files
```

### 6.4 Security Scanning

```bash
# Gitleaks secret scanning
npx gitleaks protect --config .gitleaks.toml

# Semgrep security scanning
npx semgrep --config=p/full,recommended --json --output=semgrep-results.json .

# OSV vulnerability scanning
npx osv-scanner --update

# Run via GitHub Actions (check.yml)
npm run quality-gate  # or equivalent CI step
```

### 6.4 Typecheck and Lint

```bash
# TypeScript type checking
npm run typecheck

# ESLint
npm run lint

# Prettier formatting check
npm run prettier

# Prettier apply (auto-fix)
npm run prettier:apply
```

---

## 6. Test Results Summary Expected

| Test Type | Total | Passed | Failed | Skipped |
|-----------|-------|--------|--------|---------|
| Unit: app project | ~60 | ≥ 50 | 0 | 0 |
| Unit: functions project | ~25 | ≥ 20 | 0 | 0 |
| Unit: claude project | ~15 | ≥ 10 | 0 | 0 |
| E2E tests | ~40 | ≥ 35 | 0 | 0 |
| RLS integration tests | ~15 | ≥ 12 | 0 | 0 |
| Security checks (gitleaks, semgrep, OSV) | N/A | 0 critical findings | 0 | 0 |

---
*End of TEST_STRATEGY.md*