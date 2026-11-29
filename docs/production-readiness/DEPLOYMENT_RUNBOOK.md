# GroupCRM Deployment Runbook

**Purpose:** Procedures for deploying GroupCRM across development, staging, and production environments.

**Last Updated:** 2026-11-29  
**Owner:** DevOps / Platform Team  
**Approval Required:** Principal Engineer + Security Officer (production)

---

## 1. Environment Strategy

### Three-Tier Deployment Architecture

```
Production (prod)
  │   (manual approval, reviewed migrations, service-role restricted)
  ▼
Staging (staging)
  │   (manual approval from develop branch, migration validation)
  ▼
Development (feature branches)
  │   (auto-deploy on PR merge to develop; Vite dev server)
  └─[git merge]──┘
```

### Supabase Project Separation

| Environment | Supabase Project | Data Type | Access Level |
|-------------|-----------------|-----------|--------------|
| **Development** | `groupcrm-dev` (local) or `groupcrm-staging` | Ephemeral, resets on reset | Developer service-role key; auto-applies migrations |
| **Staging** | `groupcrm-staging` (cloud) | Near-production data, isolated | Staging service-role key; migration approval required |
| **Production** | `groupcrm-prod` (cloud) | Real customer data | **Restricted** service-role key; migration review required; no direct console access |

**Never** push production migrations without staging validation first.  
**Never** use production service-role key in development or staging environments.

### Domain Strategy

| Environment | Frontend URL | Supabase Instance | Notes |
|-------------|-------------|-------------------|-------|
| **Development** | `http://localhost:5173/` | `127.0.0.1:54321` (local Supabase) | Vite dev server; `VITE_IS_DEMO=false`; local Supabase offline fallback applies |
| **Staging** | `https://staging.groupcrm.[domain]` | `staging.groupcrm.supabase.co` | Separate Supabase project; mirrors prod schema; no real customer data |
| **Production** | `https://app.groupcrm.[domain]` | `app.groupcrm.supabase.co` | Verified production domain; real customer data; strict RLS enforcement |

**Environment Variables by Tier:**

| Variable | Dev | Staging | Production |
|----------|-----|---------|------------|
| `VITE_SUPABASE_URL` | `http://127.0.0.1:54321` | `https://staging.project.supabase.co` | `https://prod.project.supabase.co` |
| `VITE_SB_PUBLISHABLE_KEY` | `sb_publishable_dev...` | `sb_publishable_staging...` | `sb_publishable_prod...` |
| `VITE_IS_DEMO` | `false` | `false` | `false` (must never be `true`) |
| `VITE_INBOUND_EMAIL` | test address | staging-inbound@... | production-inbound@... |
| `VITE_ATTACHMENTS_BUCKET` | `attachments-dev` | `attachments-staging` | `attachments` (production bucket) |
| `SERVICE_ROLE_KEY` | local dev only | staging-service-role-key | production-service-role-key |
| `POSTMARK_SERVER_TOKEN` | not needed (dev mode) | staging token | production token (rotated regularly) |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | dev keys | staging keys | production keys (rotated quarterly) |

---

## 2. Deployment Workflow

### 2.1 Feature Branch Development

```bash
# 1. Branch from develop
git checkout -b feature/some-feature develop

# 2. Work, commit, push
git add .
git commit -m "feat: add some feature"
git push origin feature/some-feature

# 3. Pull request created (require PR template)
#   - Template includes: description, testing approach, RLS impact, deployment notes
#   - Reviewers required: 2 (one senior engineer, one security champion)

# 4. Automatic deployment to development
#   - GitHub Actions workflow triggers on push to feature branch
#   - Vite dev server auto-starts at http://localhost:5173 (or Codespace)
#   - Supabase local migration auto-applies (npx supabase migration up --local)
#   - Health check: http://localhost:5173/health should return ok
```

### 2.2 Staging Deployment

```bash
# 1. Merge to staging (PR required, must pass all checks)
git checkout staging
git merge --no-ff feature/some-feature

# 2. Run migration validation (local local first)
npx supabase db diff --local -f staging_check
#    Review diff — must be backward-compatible
#    If breaking changes: create feature branch to fix, do not merge as-is

# 3. Apply migrations to local local for verification
npx supabase migration up --local

# 4. Push to Supabase staging project
supabase db push --project-ref groupcrm-staging
supabase functions deploy --project-ref groupcrm-staging

# 5. Run RLS security validation
npm run test:security:rls  # custom test script (new; validates cross-tenant isolation)

# 6. Verify staging health endpoints
curl -s http://staging.groupcrm.[domain]/health
# Should return: {"status":"ok","services":{"supabase":"ok","database":"ok","rls":true}}

# 7. Manual approval gate
#   - Principal Engineer signs off: "Staging deployment verified, RLS tests pass"
#   - Security Officer confirms no new secrets or config drift
#   - THEN promote to production (or iterate)
```

### 2.3 Production Deployment

```bash
# 1. Merge to main (PR with mandatory reviewers + security review)
git checkout main
git merge --no-ff feature/some-feature

# 2. Run migration validation against production schema
npx supabase db diff --local -f production_check
#    Critical: diff must be backward-compatible
#    NO destructive column drops or data loss allowed without explicit approval

# 3. Apply migrations to local local first (safety net)
npx supabase migration up --local

# 4. Push to Supabase production project
supabase db push --project-ref groupcrm-prod
supabase functions deploy --project-ref groupcrm-prod

# 5. Run RLS security validation (staging-tested patterns)
npm run test:security:rls

# 6. Final approval gate — human reviewer confirms
#   - "Production migration validated; RLS tests pass; no secrets exposed; diff is safe"
#   - This is the GO/NO-GATE decision point

# 7. Deploy frontend static bundle
npm run build
#   - Output: dist/ directory with static assets
#   - Deploy to hosting: GitHub Pages, Netlify, or Supabase Storage CDN

# 8. Post-deployment verification
curl -s https://app.groupcrm.[domain]/health
curl -s https://app.groupcrm.[domain]/ready
# Both should return success; run smoke test suite
```

---

## 3. Rollback Procedure

### 3.1 Rollback from Production

**Scenario:** Production deployment introduces critical bug, RLS policy breakage, or data corruption.

```bash
# 1. Identify the migration to roll back to
supabase migration list --project-ref groupcrm-prod
#    Note the previous migration version (e.g., down to v20261120000000)

# 2. Roll back one migration step (Supabase CLI)
#    Note: Supabase may not support true rollback — manual intervention often required
supabase migration rollback \
  --project-ref groupcrm-prod \
  --steps 1  # roll back 1 migration step

# 3. If native rollback fails, manual reversion required:
#   a. Restore from backup (see 3.3)
#   b. Re-apply previous migration manually
#      supabase migration up --project-ref groupcrm-prod --target <previous_migration>
#   c. Verify RLS policies still intact
npm run test:security:rls

# 4. Roll back frontend bundle
#   - Deploy previous dist/ directory (git checkout previous commit -- dist/)
#   - Or: npm run build -- -o previous-build-reference

# 5. Redeploy frontend
#   - Serve previous static version

# 6. Verify
#   - Health checks pass
#   - RLS policies intact (run test:security:rls)
#   - Critical business workflows functional (create, read, update, delete test cases)
#   - Audit log captures rollback actions

# 7. Post-rollback actions
#   - Document rollback event in incident timeline
#   - Root cause analysis started
#   - Follow-up deployment scheduled after fix validation
   # 8. Notify stakeholders
   #    - Team: #general-chat
   #    - Security: security-channel
   #    - Leadership: email summary
```

### 3.2 Rollback from Staging

**Scenario:** Staging deployment has issues — lower risk than production.

```bash
# Same rollback procedure as production but for staging project
# Lower risk — can re-test before promoting again

# 1. List staging migrations
supabase migration list --project-ref groupcrm-staging

# 2. Roll back step
supabase migration rollback --project-ref groupcrm-staging --steps 1

# 3. Re-verify and re-promote if fixed
#   - Run full test suite
#   - Re-run RLS security validation
#   - If all pass, re-merge feature branch and promote to prod
```

### 3.3 Database Backup and Restore

```bash
# 3.3.1 Create backup (before any destructive operation)
supabase db dump --project-ref groupcrm-prod > backup-$(date +%Y%m%d-%H%M%S).sql

# 3.3.2 Restore from backup
#   Option A: Supabase point-in-time recovery (PITR — Pro+ plan)
#     supabase db restore --project-ref groupcrm-prod --point-in-time "2026-11-29T14:30:00Z"

#   Option B: Manual SQL restore
psql "postgresql://postgres:PASSWORD@prod-instance" < backup-20261129-143000.sql

# 3.3.3 Verify restoration
#   - Compare record counts pre and post restore
#   - Run RLS security tests: npm run test:security:rls
#   - Check audit log for restoration events
#   - Validate data integrity (spot-check key records)
```

---

## 4. Health Check Endpoints

### 4.1 `/health` (General Health)

```bash
GET https://app.groupcrm.[domain]/health
```

**Response (success):**
```json
{
  "status": "ok",
  "services": {
    "supabase": "ok",
    "database": "ok",
    "rls": true,
    "storage": "ok",
    "edge-functions": "ok"
  },
  "timestamp": "2026-11-29T14:30:00Z",
  "version": "0.1.0",
  "environment": "production"
}
```

**Response (degraded):**
```json
{
  "status": "degraded",
  "services": {
    "supabase": "ok",
    "database": "ok",
    "rls": "limited",  // some tables without RLS
    "storage": "ok"
  },
  "timestamp": "2026-11-29T14:30:00Z",
  "details": "Some RLS policies missing on metadata tables"
}
```

**Response (error):**
```json
{
  "status": "error",
  "services": {
    "supabase": "error",
    "database": "error"
  },
  "timestamp": "2026-11-29T14:30:00Z",
  "error": "Supabase connection failed"
}
```

---

### 4.2 `/ready` (Readiness)

```bash
GET https://app.groupcrm.[domain]/ready
```

**Response (ready):**
```json
{
  "ready": true,
  "checks": {
    "supabase_auth": true,
    "database_connection": true,
    "rls_policies_active": true,
    "migrations_up_to_date": true,
    "storage_buckets_ok": true,
    "edge_functions_deployed": true
  }
}
```

**Response (not ready):**
```json
{
  "ready": false,
  "checks": {
    "supabase_auth": false,     // auth service down
    "database_connection": true,
    "rls_policies_active": false,  // RLS not fully enabled
    "migrations_up_to_date": true,
    "storage_buckets_ok": false,   // bucket policy issue
    "edge_functions_deployed": true
  },
  "error": "RLS policies missing on departments table"
}
```

---

### 4.3 `/live` (Liveness)

```bash
GET https://app.groupcrm.[domain]/live
```

**Response:**
```json
{
  "alive": true
}
```

**Purpose:** Kubernetes/container orchestration liveness probe. If this returns error, orchestrator restarts the container.

---

## 5. Incident Response

### 5.1 Critical Security Incident

| Step | Action | Owner | Timeframe |
|------|--------|-------|-----------|
| 1 | **Identify scope** — which tenants/orgs affected, what data accessed | On-call engineer | < 15 min |
| 2 | **Revoke compromised credentials** — API keys, service-role tokens, JWT secrets | Security officer | < 30 min |
| 3 | **Roll back** recent deployments if related | DevOps lead | < 1 hr |
| 4 | **Notify** on-call engineer and security team | Incident bot / PagerDuty | < 15 min |
| 5 | **Document** incident in audit log | On-call engineer | < 30 min |
| 6 | **Root cause analysis** — fix deployment, patch RLS, rotate secrets | Principal engineer + DevOps | < 24 hr |
| 7 | **Restore** from backup if data corruption confirmed | DevOps lead | As needed |
| 8 | **Communicate** with affected customers | Customer success manager | Within 24 hr |

### 5.2 Database Failure

| Step | Action | Owner |
|------|--------|-------|
| 1 | Check Supabase dashboard for errors (connection pool, replication lag) | On-call engineer |
| 2 | Verify backup availability (last successful backup timestamp) | DevOps lead |
| 3 | Test restoration in isolated environment | DevOps lead + QA |
| 4 | Apply backup if corruption confirmed | DevOps lead |
| 5 | Validate RLS policies intact after restoration | QA + Security officer |
| 6 | Communicate with affected customers | Customer success manager |

### 5.3 Edge Function Failure

| Step | Action | Owner |
|------|--------|-------|
| 1 | Check function logs in Supabase dashboard | DevOps lead |
| 2 | Verify environment variables configured correctly | DevOps lead |
| 3 | Redeploy function if configuration issue | DevOps lead |
| 4 | Fallback to alternative processing path (if available) | Lead developer |
| 5 | Document failure and fix | Lead developer |

### 5.4 Session Revocation

| Step | Action | Owner |
|------|--------|-------|
| 1 | Revoke all active sessions via Supabase dashboard | Security officer |
| 2 | Notify users to re-login | Customer success manager |
| 3 | Investigate cause of forced revocation | Principal engineer |
| 4 | Implement fix to prevent recurrence | Engineering team |

---

## 6. Runbook Metadata

| Field | Value |
|-------|-------|
| **Owner** | DevOps / Platform Team |
| **On-Call Schedule** | Rotating weekly; see https://team.company.com/oncall |
| **Escalation** | P1 → P2 → P3: security officer → principal engineer → engineering manager |
| **Last Updated** | 2026-11-29 |
| **Next Review** | 2026-12-29 (or after any major deployment) |
| **Approved By** | Principal Engineer + Security Officer |
| **Distribution** | Internal wiki, GitHub Wiki, team Slack channel |

---
*End of DEPLOYMENT_RUNBOOK.md*