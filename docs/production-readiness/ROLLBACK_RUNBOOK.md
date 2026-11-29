# GroupCRM Rollback Runbook

**Purpose:** Procedures for rolling back GroupCRM changes in the event of a failed deployment, migration, or configuration change.

**Last Updated:** 2026-11-29  
**Owner:** Platform Engineering  
**Supported Rollback Types:** 5 categories (detailed below)

---

## 1. Supported Rollback Types

### 1.1 Frontend Bundle Rollback

**When:** Build artifacts corrupt, new release causes critical UI breakage, dependencies conflict, or runtime errors in production.

**Procedure:**
```bash
# 1. Identify previous good build
# Check git history or deployment tags
git log --oneline --decorate -20
# Or list deployed versions
# (depends on hosting platform)

# 2. Deploy previous build
# Option A: Git checkout previous dist/ state
git checkout <previous-commit> -- dist/

# Option B: Redeploy previous build artifact
# (platform-dependent; e.g., GitHub Pages: npm run ghpages:deploy <sha>)

# Option C: Use previous deployment
#   - If GitHub Pages: npm run ghpages:deploy <previous-sha>
#   - If Netlify: use previous publish ID from dashboard

# 3. Verify
#   - Browse application, confirm functionality
#   - Run smoke test suite: npm run test:smoke
#   - Health checks: curl /health returns ok
```

### 1.2 Supabase Migration Rollback

**When:** Migration introduces breaking change, data loss, RLS policies disabled, performance regression, or migration fails `db push`.

**Procedure:**
```bash
# 1. List current migrations
supabase migration list --project-ref groupcrm-prod

# 2. Check migration details
supabase migration show --project-ref groupcrm-prod <migration_name>

# 3. Attempt native rollback (Supabase CLI)
#    Note: Supabase may not support true rollback — may need manual intervention
supabase migration rollback \
  --project-ref groupcrm-prod \
  --steps 1  # roll back 1 migration step

#    If rollback exits with error, proceed to manual reversion:

# 4. Manual reversion (if native rollback fails):
#   a. Restore from backup (see 1.4)
#   b. Re-apply previous migration
#      supabase migration up \
#        --project-ref groupcrm-prod \
#        --target <previous_migration_version>

#   c. Verify RLS policies still intact
npm run test:security:rls

#   d. Re-deploy frontend
npm run build

# 5. Example: Revert a column rename
#    If organizations.tenant_id was renamed from companies.tenant_id:
#      ALTER TABLE public.organizations RENAME COLUMN tenant_id TO companies_tenant_id;

#    Or re-apply the original column:
#      ALTER TABLE public.organizations ADD COLUMN companies_tenant_id INTEGER;
#      -- copy data from existing column if needed
#      UPDATE public.organizations SET companies_tenant_id = tenant_id;
#      ALTER TABLE public.organizations DROP COLUMN tenant_id;

#    Then re-apply migrations
npx supabase migration up --local

# 6. Run RLS validation after rollback
npm run test:security:rls -- --reporter=verbose
```

### 1.3 Supabase Schema Rollback

**When:** Schema changes break RLS, column/renames cause application errors, or trigger unintended side effects.

**Procedure:**
```bash
# 1. Identify the problematic schema change
#    Review 01_tables.sql, 02_functions.sql, 03_views.sql changes
#    Compare with previous known-good state

# 2. Restore previous schema state
#    Option A: Use pg_dump to restore backup
#      pg_dump -d $DB_URL --schema-only > previous-schema.sql

#    Option B: Revert individual column/table changes
#      ALTER TABLE public.organizations RENAME COLUMN new_col TO old_col;
#      ALTER TABLE public.organizations DROP COLUMN new_col;

#    Or re-apply the original column:
#      ALTER TABLE public.organizations ADD COLUMN old_col TYPE INTEGER;
#      -- copy data from new column if data exists
#      UPDATE public.organizations SET old_col = new_col;
#      ALTER TABLE public.organizations DROP COLUMN new_col;

# 3. Re-apply migrations (if reverted manually)
npx supabase migration up --local

# 4. Verify RLS policies
#    Check 05_policies.sql still applies correctly
#    Run: npm run test:security:rls

# 5. Example: Revert a table rename (if applicable)
#    ALTER TABLE public.organizations RENAME TO companies;
#    -- or restore from backup
```

### 1.4 Edge Function Rollback

**When:** New function breaks, secrets exposed, API changes incompatible, or function throws 50+ errors in short window.

**Procedure:**
```bash
# 1. List deployed functions
supabase functions list --project-ref groupcrm-prod

# 2. Roll back to previous version
#    Supabase does not have native function version rollback
#    Manual approach:

#   a. Save current function code (git stash or copy)
#      cp supabase/functions/email-send/index.ts ./backup-index.ts

#   b. Restore previous version from git history
#      git checkout <previous-commit> -- supabase/functions/email-send/index.ts

#   c. Redeploy the function
supabase functions deploy email-send \
  --project-ref groupcrm-prod

#   d. Verify
supabase functions invoke email-send \
  --project-ref groupcrm-prod \
  --data '{"organization_id":"test","to":"test@test.com","subject":"test"}'

# 3. If function code was completely broken:
#   a. Restore from backup (step a above)
#   b. Manually edit the restored code to fix the issue
#   c. Redeploy

# 4. Function-specific notes:
#   - email-send: verify POSTMARK_SERVER_TOKEN, POSTMARK_FROM_EMAIL env vars
#   - mcp: verify SQL AST validation, schema restrictions
#   - mfa-setup: verify MFA TOTP setup flow
#   - All functions: re-verify CORS and rate limits after redeploy
```

### 1.5 Configuration Rollback

**When:** Environment variables misconfigured, feature flags wrong, RLS policies incorrect, or wrong Supabase project referenced.

**Procedure:**
```bash
# 1. Identify the misconfigured value
#   - Check GitHub Actions secrets (if CI-related)
#   - Check .env files (if local/dev)
#   - Check Supabase dashboard (if project/ref-related)

# 2. Restore from backup
#   a. GitHub Actions: restore previous secret configuration via UI or API
#   b. .env files: restore from .env.example or git history
#      git checkout <previous-commit> -- .env

#   c. RLS policy rollback
#      Re-apply known-good policy set from 05_policies.sql
#      npx supabase db push --local to apply local schema

#   d. Feature flag rollback
#      Update VITE_IS_DEMO or feature flag in config file
#      Re-deploy application

#   e. Supabase project reference rollback
#      If wrong project ref: re-point to correct project
#      supabase functions deploy --project-ref correct-project-ref

# 3. Verify
#   - Run health checks: curl /health
#   - Run security tests: npm run test:security:rls
#   - Run full test suite: npm test

# 4. Feature flag specifics:
#   - VITE_IS_DEMO: must never be "true" in production
#   - Feature flags in feature/feature-flags.ts (if exist)
#   - Environment variable overrides in CI (GitHub Actions secrets)

# 5. RLS policy rollback example:
#    # Re-apply the organizations SELECT policy
#    CREATE POLICY "Enable read access for tenant members" ON public.organizations
#      FOR SELECT TO authenticated USING (
#        EXISTS (SELECT 1 FROM public.tenant_memberships ucm
#          WHERE ucm.user_id = auth.uid()
#          AND ucm.tenant_id = organizations.tenant_id
#          AND ucm.status = 'active')
#        OR public.is_admin_scope('organization')
#      );
```

### 1.6 Database Data Rollback

**When:** Accidental data deletion, wrong updates, incorrect migrations, or lost records.

**Procedure:**
```bash
# 1. Identify what data was affected
#    Check audit_logs table for change history
SELECT * FROM public.audit_logs
WHERE action IN ('deleted', 'updated', 'inserted')
  AND created_at >= NOW() - INTERVAL '1 hour'
ORDER BY created_at DESC
LIMIT 50;

# 2. Restore from backup
#    Option A: Point-in-time recovery (Supabase Pro+)
#      supabase db restore --project-ref groupcrm-prod \
#        --point-in-time "2026-11-29T14:00:00Z"

#    Option B: Manual data restoration from pg_dump backup
#      psql "postgresql://user:pass@host/db" < backup-file.sql
#      -- Target specific table INSERTs

#    Option C: Re-insert from application logs or recovery records
#      Identify lost records from business context
#      INSERT INTO public.contacts (...) VALUES (...);
#      INSERT INTO public.deals (...) VALUES (...);

# 3. Verify restoration
#    - Cross-check record counts: SELECT COUNT(*) FROM affected_tables;
#    - Validate RLS policies still work: SELECT * FROM public.contacts WHERE tenant_id = 'test-org-a';
#    - Run application tests: npm run test:unit:app
#    - Spot-check data integrity (compare pre-incident vs post-restoration)

# 4. If backup not available:
#    a. Manually re-insert lost records from application logs or business context
#    b. Contact Supabase support for point-in-time recovery (if Pro+ plan)
#    c. Accept data loss and document as incident (last resort)

# 5. Post-restoration actions:
#    - Run full RLS security validation
#    - Update incident timeline
#    - Document root cause (why did backup/restore fail/fall short?)
#    - Improvement item: enhance backup strategy
```

---

## 2. Rollback Decision Matrix

| Situation | Rollback Type | Estimated Time | Risk Level | Requires Approval |
|-----------|--------------|----------------|------------|-------------------|
| UI broken in new release | Frontend bundle | 10-15 minutes | Low | Team lead |
| Migration introduces RLS breakage | Migration/schema | 30-45 minutes | High | Principal engineer |
| Edge function crashes production | Function rollback | 15-20 minutes | Medium | DevOps lead |
| Secrets accidentally exposed | Configuration | 5-10 minutes | Critical | Security officer + Principal engineer |
| Data accidentally deleted | Data rollback | 20-30 minutes | Critical | Principal engineer + DBA |
| Database schema change breaks app | Schema rollback | 30-45 minutes | High | Principal engineer + DBA |

---

## 3. Emergency Rollback Triggers (Auto-initiate)

✅ Frontend build fails production validation  
✅ Database migration fails `db push`  
✅ Critical RLS policy disabled or removed  
✅ Service-role key or secret accidentally committed to repo  
✅ Edge function throws 50+ errors in 1-minute window  
✅ Unauthorized data access detected in audit logs  
✅ Storage bucket policy accidentally made public  
✅ Feature flag `VITE_IS_DEMO` set to `true` in production build  

**Any of the above triggers automatic rollback initiation** via on-call engineer notification.

---

## 4. Post-Rollback Checklist

- [ ] Application startup successful (`/health` returns `ok`)
- [ ] All RLS policies intact and enforcement verified (run `npm run test:security:rls`)
- [ ] Health endpoints returning `ok` (`/health`, `/ready`)
- [ ] Critical business workflows functional (create, read, update, delete test cases pass)
- [ ] No data corruption detected (compare record counts, spot-check data)
- [ ] Audit log captures rollback actions
- [ ] Documentation updated with rollback event (incident timeline)
- [ ] Stakeholder notification sent (team, security, leadership as appropriate)
- [ ] Root cause analysis started (issue tracked, fix planned)
- [ ] Follow-up deployment scheduled after fix validation (minimum 24-hr wait)
- [ ] Lessons learned documented (Confluence/Notion page)

---

## 5. Rollback Drill Schedule

| Frequency | Drill Type | Participants | Duration |
|-----------|------------|--------------|----------|
| **Quarterly** | Full rollback drill (production migration + frontend bundle) | On-call engineer, DevOps lead, Principal engineer, Security officer | 2 hours |
| **Monthly** | Migration rollback only (supabase migration rollback) | DevOps lead, Engineer who merged migration | 1 hour |
| **After each P0/P1** | targeted rollback test (relevant type only) | Team lead + relevant specialist | 30 min |

**Drill Goal:** Verify rollback procedures work as documented; identify gaps or missing steps; update runbook based on actual experience.

---
*End of ROLLBACK_RUNBOOK.md*