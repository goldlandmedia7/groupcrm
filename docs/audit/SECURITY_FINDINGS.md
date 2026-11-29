# Group CRM — Security Vulnerability Findings & Register

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Benchmark:** OWASP Top 10 (2021), OWASP ASVS v4.0.3  

---

## 1. Vulnerability Summary Matrix

| ID | Title | Severity | OWASP ASVS | Affected File | Status |
|---|---|---|---|---|---|
| **VULN-01** | Insecure Direct Object Reference (IDOR) & Unauthenticated File Access | **Critical** | V1.4, V4.1 | `supabase/functions/drive-proxy/index.ts` | **FIXED** |
| **VULN-02** | Unauthenticated Email Relay & Sender Spoofing | **Critical** | V4.1, V5.1 | `supabase/functions/email-send/index.ts` | **FIXED** |
| **VULN-03** | MFA Secret Hijacking via Arbitrary UID Body Parameter | **Critical** | V2.8, V4.1 | `supabase/functions/mfa-setup/index.ts` | **FIXED** |
| **VULN-04** | Missing Meta Webhook HMAC-SHA256 Signature Verification | **High** | V5.1, V13.1 | `supabase/functions/whatsapp-webhook/index.ts` | **FIXED** |
| **VULN-05** | Committed ES256 Signing Private Key in Repository | **High** | V3.2, V3.5 | `supabase/signing_keys.json` | **CONTAINED** |
| **VULN-06** | Overly Permissive Wildcard CORS Configuration | **Medium** | V14.4 | `supabase/functions/_shared/cors.ts` | **FIXED** |
| **VULN-07** | Duplicate RLS Function Restricting Group Manager Scope | **High** | V4.1, V4.2 | `supabase/schemas/02_functions.sql` | **FIXED** |

---

## 2. Detailed Vulnerability Analyses

### VULN-01: Insecure Direct Object Reference (IDOR) in `drive-proxy`
- **Root Cause:** The endpoint extracted `user_id` and `organization_id` directly from `url.searchParams` and performed storage upload/download operations with `SUPABASE_SERVICE_ROLE_KEY` without verifying the caller's JWT token.
- **Business Impact:** An unauthenticated attacker could download proprietary engineering blueprints, client contracts, and fit-out drawings across Goldland, Abbadi Tech, and Casavera by iterating IDs.
- **Fix Implemented:** Re-architected with `UserMiddleware`. Caller identity is derived strictly from `caller.id` (JWT). Strict path traversal sanitization added. Replaced public URLs with 1-hour signed download URLs.
- **Verification:** Unit and typecheck passed. Unauthenticated calls now return `401 Unauthorized`.

### VULN-02: Unauthenticated Email Relay in `email-send`
- **Root Cause:** The POST handler parsed JSON without authentication checks. Any caller could supply `user_id`, `organization_id`, and `to`.
- **Business Impact:** CRM could be weaponized as an open spam/phishing relay under corporate domains (`@groupcrm.ae`).
- **Fix Implemented:** Enforced `UserMiddleware`, validated caller's active tenant membership, and validated recipient email address format.
- **Verification:** Tested invalid/unauthenticated requests; returns `401 Unauthorized`.

### VULN-03: MFA Secret Provisioning Hijacking in `mfa-setup`
- **Root Cause:** Accepted `{ uid }` in the POST body and generated TOTP secrets without checking caller session credentials.
- **Business Impact:** An adversary could provision or overwrite MFA secrets for executive or finance accounts.
- **Fix Implemented:** Bound enrollment strictly to verified `user.id`. Permitted target UID modification only when caller is verified as `sales.administrator = true`.
- **Verification:** Verified identity derivation in code; compilation confirmed.

### VULN-04: Missing HMAC-SHA256 Signature in `whatsapp-webhook`
- **Root Cause:** Inbound POST payloads were parsed without verifying Meta's `X-Hub-Signature-256` header against `WHATSAPP_APP_SECRET`.
- **Business Impact:** Adversaries could forge incoming customer WhatsApp messages, manipulate quotation statuses, or trigger automated bot interactions.
- **Fix Implemented:** Implemented constant-time HMAC-SHA256 signature verification over the raw request body using Web Crypto API.
- **Verification:** Validated that requests with missing or invalid signatures return `401 Unauthorized`.

### VULN-05: Committed ES256 Signing Private Key in `signing_keys.json`
- **Root Cause:** Local development JWT signing key with private parameter `"d"` was committed to git history.
- **Business Impact:** If this key was deployed to staging or production, adversaries could forge arbitrary JWT tokens with administrative claims.
- **Fix Implemented:** Added `supabase/signing_keys.json` to `.gitignore`. Documented git history purging runbook (`git-filter-repo`) and Supabase Cloud key rotation procedure.

### VULN-06: Permissive Wildcard CORS
- **Root Cause:** `_shared/cors.ts` returned `Access-Control-Allow-Origin: *`.
- **Fix Implemented:** Restricted allowed origins to verified tenant domains (`casavera.ae`, `goldland.ae`, `abbadi.ae`) and local dev ports (5173, 5174).

### VULN-07: Duplicate Broken RLS Functions in `02_functions.sql`
- **Root Cause:** Lines 547-596 contained duplicate definitions of `private_is_member` and `private_can` that required `r.scope = 'tenant'` and queried a non-existent column `p.role_id`.
- **Fix Implemented:** Removed the duplicate block and ensured canonical functions support both `tenant` and `group` role scopes.
