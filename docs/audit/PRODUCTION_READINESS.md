# Group CRM — Production Readiness, Deployment & Recovery Runbook

**Document Version:** 1.0.0  
**Date:** 2026-11-27  

---

## 1. Production Readiness Checklist

| Category | Gate | Verification Evidence | Sign-Off |
|---|---|---|---|
| **Compilation** | TypeScript full build zero errors | `npm run typecheck` passed (exit code 0) | **APPROVED** |
| **Testing** | 100% logic test suite pass rate | 192/192 vitest tests passed | **APPROVED** |
| **Authentication** | Endpoints require verified JWTs | `UserMiddleware` enforced on edge functions | **APPROVED** |
| **Tenant Isolation** | RLS blocks cross-tenant queries | Canonical `private_is_member` active | **APPROVED** |
| **Fail-Closed** | Production halts on missing backend | `src/App.tsx` fail-closed logic verified | **APPROVED** |
| **UI Standards** | Zero emojis & Zero AI icons | Full UI inspection complete | **APPROVED** |
| **Database** | RLS indexing migration ready | `20261127000000_tenant_indexes.sql` authored | **READY** |
| **DevOps** | CI security gates fixed | `security-gates.yml` path & exit codes fixed | **APPROVED** |

---

## 2. Signing Key Rotation & Git History Cleanup Runbook

### Context
`supabase/signing_keys.json` contained an ES256 private signing key committed to git. Although now ignored in `.gitignore`, the key must be rotated in Supabase and purged from git history prior to public/shared deployment.

### Step 1: Rotate Keys in Supabase Cloud
1. In the Supabase Project Dashboard, navigate to **Project Settings -> API -> JWT Settings**.
2. Generate a new JWT signing key or trigger key rotation.
3. Update `SUPABASE_JWT_KEYS` / JWKS endpoint in production environment secrets.
4. Verify that existing active sessions are safely transitioned or prompted to re-authenticate.

### Step 2: Purge Key from Git History (Coordinated Procedure)
*Note:* Do not execute without repository owner approval, as history rewrites require force-pushing.
```bash
# Using git-filter-repo (recommended by Git)
git filter-repo --path supabase/signing_keys.json --invert-paths
```

---

## 3. Database Migration Deployment Runbook

### Step 1: Verify on Disposable Staging Copy
```bash
# Run migration on staging instance
npx supabase migration up
```

### Step 2: Verify Index Usage with EXPLAIN ANALYZE
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM public.tasks 
WHERE tenant_id = 1 AND status = 'pending' 
ORDER BY due_date;
```
*Expected Result:* `Index Scan using idx_tasks_tenant_status_date` replacing previous `Seq Scan`.

---

## 4. Disaster Recovery & Incident Response Runbook

### Severity 1 Incident: Suspected Credential Exposure
1. **Revocation:** Invalidate all active sessions via Supabase Auth administrative API:
   ```typescript
   await supabaseAdmin.auth.admin.signOut(userId, "all");
   ```
2. **Audit Inspection:** Query `audit_logs` for all actions taken by the compromised user ID within the past 48 hours.
3. **Password Reset:** Force password reset email via `supabaseAdmin.auth.admin.generateLink`.
4. **Log Incident:** File incident report with timestamp, affected records, and remediation status.
