# Goldland Contracting — Private Group CRM Infrastructure & Security Guide

## 1. Domain & Subdomain Architecture (`goldlandcontracting.ae`)

| Service | Hostname | Hosting | Status |
|---|---|---|---|
| **Public Company Website** | `https://goldlandcontracting.ae` (`www`) | Vercel (`216.198.79.1`) | Untouched |
| **Company Email** | `@goldlandcontracting.ae` | Zoho Mail (`mx.zoho.com`, `mx2.zoho.com`, `mx3.zoho.com`) | Untouched |
| **Production Private CRM** | `https://groupcrm.goldlandcontracting.ae` | GitHub Pages + Prod Supabase + LiveKit Cloud | New Subdomain |
| **QA Private CRM** | `https://qa-groupcrm.goldlandcontracting.ae` | Dedicated QA GitHub Pages Repo (`Asjad-Zaki/groupcrm-qa`) or Vercel + QA Supabase | New Subdomain |

---

## 2. Tasjeel.ae DNS Configuration Instructions

Log in to your **Tasjeel.ae** DNS management panel (`ns3.tasjeel.ae` / `ns4.tasjeel.ae`).
**Do NOT modify existing `@`, `www`, `MX`, `SPF`, or `DKIM` records.**

Add only these two `CNAME` records after your hosting target is ready:

| Type | Host / Name | Value / Target | TTL | Purpose |
|---|---|---|---|---|
| `CNAME` | `groupcrm` | `asjad-zaki.github.io` | 300 / Auto | Production CRM (`groupcrm.goldlandcontracting.ae`) |
| `CNAME` | `qa-groupcrm` | `asjad-zaki.github.io` (or QA Vercel/Pages target) | 300 / Auto | QA CRM (`qa-groupcrm.goldlandcontracting.ae`) |

### SSL / HTTPS
- In GitHub Repository **Settings → Pages**:
  - Set Custom Domain to `groupcrm.goldlandcontracting.ae` (for Production repo) and `qa-groupcrm.goldlandcontracting.ae` (for QA repo).
  - Enable **Enforce HTTPS** (automatic Let's Encrypt certificate issuance & renewal).

---

## 3. Network & Zero Trust Access Restrictions (Recommended)

Because Goldland Contracting, Abbadi Tech, and Casavera engineers work across mobile devices and construction sites, **static office IP allowlisting alone is brittle**.

**Recommended Layered Access Architecture:**
1. **Layer 1 — Cloudflare Access (Zero Trust Identity Proxy, Recommended)**:
   - Proxy `groupcrm.goldlandcontracting.ae` and `qa-groupcrm.goldlandcontracting.ae` through Cloudflare Zero Trust (or use Cloudflare DNS + Access).
   - Create an Access Application policy requiring verified login from approved company email domains (`@goldlandcontracting.ae`, `@abbaditech.com`, `@casaverainteriors.com`, `@groupcrm.ae`) or explicit employee email list before the SPA even loads.
   - Add a bypass rule **only** for `/#/m/*` if external clients join LiveKit meetings via waiting-room links.
2. **Layer 2 — Mandatory Supabase Auth + MFA**:
   - Public registration is disabled (`/sign-up` redirects to `/login`; set `enable_signup = false` in Supabase Auth settings).
   - Employees are provisioned strictly by Administrators via the `users` Edge Function.
   - Deactivating an employee sets `sales.disabled = true` and `ban_duration: "87600h"` in Supabase Auth, immediately revoking session refresh.
3. **Layer 3 — Postgres Row-Level Security (RLS) & Edge Function Middleware**:
   - Every table in `public` has RLS enabled (`scripts/check-rls.mjs`).
   - All authenticated Edge Functions validate caller JWTs via `UserMiddleware` and enforce `ALLOWED_ORIGINS` CORS (`cors.ts`).
   - Direct unauthenticated API calls to Postgres REST or protected Edge Functions are rejected (`401`/`403`).

---

## 4. Database Isolation, Backups & Migration Policy

- **Strict Isolation**: QA (`qa-groupcrm.goldlandcontracting.ae`) and Production (`groupcrm.goldlandcontracting.ae`) use completely separate Supabase projects, database passwords, LiveKit credentials, and `SUPABASE_SERVICE_ROLE_KEY` secrets.
- **No Production Data in QA**: Never copy production customer/financial records to QA without anonymization.
- **Backward-Compatible Migrations**: All schema changes in `supabase/migrations/` must be additive (`ADD COLUMN ... NULL`, `CREATE TABLE IF NOT EXISTS`) so rollbacks never break the live schema.
- **Backups**: Enable Supabase Daily Automated Backups (and Point-in-Time Recovery on Pro plans) for Production, and verify restoration quarterly against a staging branch.

---

## 5. Monitoring, Health Checks & Acceptance Checklist

- **Health Endpoint**: `GET https://<project>.supabase.co/functions/v1/health` checks Edge Runtime + Postgres `tenants` table connectivity (`200 ok` / `503 degraded`, `Cache-Control: no-store`).
- **CI/CD Automated Checks**: Every QA and Production deployment verifies frontend HTTP `200`, Supabase REST `< 500`, and `/functions/v1/health` HTTP `200`.

### Pre-Launch Acceptance Checklist
- [ ] `https://goldlandcontracting.ae` & Zoho Mail (`MX`) verified unaffected.
- [ ] `https://qa-groupcrm.goldlandcontracting.ae` resolves with valid SSL and passes smoke tests.
- [ ] `https://groupcrm.goldlandcontracting.ae` resolves with valid SSL.
- [ ] Supabase Auth **Disable new user signups** enabled in both QA and Production dashboards.
- [ ] GitHub **`production`** Environment has **Required Reviewers** enabled.
- [ ] Unauthenticated requests to `/rest/v1/contacts` and `/functions/v1/users` return `401`/`403`.
